import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import {
  LOGIN_LOCK_MINUTES,
  LOGIN_MAX_FAILED_ATTEMPTS,
  SESSION_IDLE_MINUTES,
  SESSION_MAX_HOURS,
} from '@sistema-dental/contracts';
import { DataSource, EntityManager } from 'typeorm';
import { AuditService, RequestContext } from '../audit/audit.service';
import { DentistUser } from '../users/dentist-user.entity';
import { AuthSession } from './auth-session.entity';
import type { AuthContext } from './auth.types';
import { dummyPasswordHash, hashPassword, verifyPassword } from './passwords';
import { buildToken, hashSecret, newSecret, parseToken, secretMatches } from './session-token';

const MINUTE = 60_000;
/** Cada cuánto se actualiza last_activity_at como máximo (evita una escritura por petición). */
const ACTIVITY_WRITE_INTERVAL_MS = MINUTE;
/** Días que se guardan las sesiones vencidas o cerradas antes de borrarlas. */
export const SESSION_RETENTION_DAYS = 30;

/** Límite por origen del login (R-1): fallos en la ventana que bloquean ese origen. */
export const LOGIN_ORIGIN_MAX_FAILURES = 10;
export const LOGIN_ORIGIN_WINDOW_MINUTES = 15;
const LOGIN_ORIGIN_RETENTION_HOURS = 24;
/** Días que un origen con login exitoso no queda sujeto al bloqueo de la cuenta. */
export const KNOWN_ORIGIN_DAYS = 30;

export const ORIGIN_BLOCKED = `Demasiados intentos desde esta conexión. Intente nuevamente en ${LOGIN_ORIGIN_WINDOW_MINUTES} minutos.`;
export const INVALID_CREDENTIALS = 'Usuario o contraseña incorrectos.';
export const ACCOUNT_LOCKED = `Cuenta bloqueada por ${LOGIN_MAX_FAILED_ATTEMPTS} intentos fallidos. Intente nuevamente en ${LOGIN_LOCK_MINUTES} minutos.`;
export const WRONG_CURRENT_PASSWORD = 'La contraseña actual no es correcta.';
export const SESSION_INVALID = 'Sesión no válida o vencida. Inicie sesión nuevamente.';

export interface LoginResult {
  token: string;
  user: DentistUser;
}

/** Login, sesiones y cambio de contraseña del dentista (RF-13, TASK-101). */
@Injectable()
export class AuthService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  private now(): Date {
    return new Date();
  }

  async login(username: string, password: string, ctx: RequestContext): Promise<LoginResult> {
    // Los fallos se confirman en la BD (intentos, bloqueo, auditoría) y el error se lanza
    // DESPUÉS de la transacción; si se lanzara dentro, el rollback borraría el conteo.
    const outcome = await this.loginTransaction(username, password, ctx);
    if (outcome.kind === 'invalid') {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    if (outcome.kind === 'locked') {
      throw new HttpException(ACCOUNT_LOCKED, HttpStatus.TOO_MANY_REQUESTS);
    }
    if (outcome.kind === 'origin_blocked') {
      throw new HttpException(ORIGIN_BLOCKED, HttpStatus.TOO_MANY_REQUESTS);
    }
    return outcome.result;
  }

  /**
   * Login con dos defensas (R-1 de la revisión F7):
   * - Límite por origen (hash de la IP): LOGIN_ORIGIN_MAX_FAILURES fallos en
   *   LOGIN_ORIGIN_WINDOW_MINUTES bloquean ese origen, sea cual sea la cuenta.
   * - Bloqueo de la cuenta (5 fallos → 15 min), que NO se aplica desde un origen en el que el
   *   dentista ya inició sesión con éxito en los últimos KNOWN_ORIGIN_DAYS días. Así un tercero
   *   no puede dejarlo fuera; ese origen conocido sigue sujeto al límite por origen.
   */
  private loginTransaction(
    username: string,
    password: string,
    ctx: RequestContext,
  ): Promise<
    | { kind: 'ok'; result: LoginResult }
    | { kind: 'invalid' }
    | { kind: 'locked' }
    | { kind: 'origin_blocked' }
  > {
    return this.dataSource.transaction(async (manager) => {
      const origin = this.audit.hashIp(ctx.ip) ?? 'desconocido';
      // Candado por origen: varios intentos simultáneos no se saltan el límite.
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`login:${origin}`]);
      const [recent] = await manager.query<{ failures: string }[]>(
        `SELECT count(*) AS failures FROM login_origin_failure
          WHERE origin_hash = $1 AND attempted_at >= now() - make_interval(mins => $2::int)`,
        [origin, LOGIN_ORIGIN_WINDOW_MINUTES],
      );
      if (Number(recent?.failures ?? 0) >= LOGIN_ORIGIN_MAX_FAILURES) {
        return { kind: 'origin_blocked' as const };
      }

      const user = await manager
        .getRepository(DentistUser)
        .createQueryBuilder('u')
        .addSelect('u.passwordHash')
        .where('lower(u.username) = lower(:username)', { username })
        .setLock('pessimistic_write')
        .getOne();

      if (!user || !user.active) {
        await verifyPassword(await dummyPasswordHash(), password);
        await this.registerOriginFailure(manager, origin, ctx);
        await this.audit.record(
          { actorKind: 'anonymous', entityType: 'dentist_user', action: 'login_failed' },
          ctx,
          manager,
        );
        return { kind: 'invalid' as const };
      }

      const now = this.now();
      const accountLocked = Boolean(user.lockedUntil && user.lockedUntil > now);
      const [known] = await manager.query<unknown[]>(
        `SELECT 1 FROM dentist_known_origin
          WHERE user_id = $1 AND origin_hash = $2
            AND last_success_at >= now() - make_interval(days => $3::int)`,
        [user.id, origin, KNOWN_ORIGIN_DAYS],
      );
      if (accountLocked && !known) {
        await this.audit.record(
          {
            actorKind: 'anonymous',
            entityType: 'dentist_user',
            entityId: user.id,
            action: 'login_blocked',
          },
          ctx,
          manager,
        );
        return { kind: 'locked' as const };
      }

      if (!(await verifyPassword(user.passwordHash, password))) {
        await this.registerOriginFailure(manager, origin, ctx);
        const attempts = user.failedAttempts + 1;
        const locks = attempts >= LOGIN_MAX_FAILED_ATTEMPTS;
        await manager.update(DentistUser, user.id, {
          failedAttempts: locks ? 0 : attempts,
          lockedUntil: locks
            ? new Date(now.getTime() + LOGIN_LOCK_MINUTES * MINUTE)
            : user.lockedUntil,
        });
        await this.audit.record(
          {
            actorKind: 'anonymous',
            entityType: 'dentist_user',
            entityId: user.id,
            action: locks ? 'account_locked' : 'login_failed',
            after: { failedAttempts: attempts },
          },
          ctx,
          manager,
        );
        // El error no distingue usuario inexistente de contraseña incorrecta.
        return { kind: 'invalid' as const };
      }

      // Si la cuenta sigue bloqueada para otros orígenes, el éxito desde un origen conocido no
      // la desbloquea (un atacante no gana intentos porque el dentista entró).
      await manager.update(DentistUser, user.id, {
        failedAttempts: 0,
        lockedUntil: accountLocked ? user.lockedUntil : null,
      });
      await manager.query(
        `INSERT INTO dentist_known_origin (user_id, origin_hash) VALUES ($1, $2)
         ON CONFLICT (user_id, origin_hash) DO UPDATE SET last_success_at = now()`,
        [user.id, origin],
      );
      // F7 · API4: sin limpieza la tabla de sesiones solo crece. Se borran las vencidas o
      // cerradas hace más de SESSION_RETENTION_DAYS (la auditoría conserva los eventos).
      await manager.query(
        `DELETE FROM auth_session
          WHERE expires_at < now() - make_interval(days => $1::int)
             OR revoked_at < now() - make_interval(days => $1::int)`,
        [SESSION_RETENTION_DAYS],
      );
      const secret = newSecret();
      const session = await manager.getRepository(AuthSession).save({
        userId: user.id,
        secretHash: hashSecret(secret),
        lastActivityAt: now,
        expiresAt: new Date(now.getTime() + SESSION_MAX_HOURS * 60 * MINUTE),
        revokedAt: null,
      });
      await this.audit.record(
        {
          actorKind: 'dentist',
          actorUserId: user.id,
          entityType: 'auth_session',
          entityId: session.id,
          action: 'login_succeeded',
        },
        ctx,
        manager,
      );
      return { kind: 'ok' as const, result: { token: buildToken(session.id, secret), user } };
    });
  }

  /** Registra un login fallido del origen; al llegar al límite lo audita una vez. */
  private async registerOriginFailure(
    manager: EntityManager,
    origin: string,
    ctx: RequestContext,
  ): Promise<void> {
    await manager.query(
      `DELETE FROM login_origin_failure
        WHERE attempted_at < now() - make_interval(hours => $1::int)`,
      [LOGIN_ORIGIN_RETENTION_HOURS],
    );
    await manager.query('INSERT INTO login_origin_failure (origin_hash) VALUES ($1)', [origin]);
    const [recent] = await manager.query<{ failures: string }[]>(
      `SELECT count(*) AS failures FROM login_origin_failure
        WHERE origin_hash = $1 AND attempted_at >= now() - make_interval(mins => $2::int)`,
      [origin, LOGIN_ORIGIN_WINDOW_MINUTES],
    );
    if (Number(recent?.failures ?? 0) === LOGIN_ORIGIN_MAX_FAILURES) {
      await this.audit.record(
        { actorKind: 'anonymous', entityType: 'login_origin', action: 'login_origin_blocked' },
        ctx,
        manager,
      );
    }
  }

  /** Valida el token de la cookie; cierra la sesión si venció por tiempo o inactividad. */
  async authenticate(token: unknown, ctx: RequestContext): Promise<AuthContext> {
    const parsed = parseToken(token);
    if (!parsed) {
      throw new UnauthorizedException(SESSION_INVALID);
    }
    const sessions = this.dataSource.getRepository(AuthSession);
    const session = await sessions.findOneBy({ id: parsed.sessionId });
    if (!session || session.revokedAt || !secretMatches(parsed.secret, session.secretHash)) {
      throw new UnauthorizedException(SESSION_INVALID);
    }

    const now = this.now();
    const idleLimit = new Date(now.getTime() - SESSION_IDLE_MINUTES * MINUTE);
    if (session.expiresAt <= now || session.lastActivityAt <= idleLimit) {
      await sessions.update(session.id, { revokedAt: now });
      await this.audit.record(
        {
          actorKind: 'system',
          actorUserId: session.userId,
          entityType: 'auth_session',
          entityId: session.id,
          action: session.expiresAt <= now ? 'session_expired' : 'session_idle_timeout',
        },
        ctx,
      );
      throw new UnauthorizedException(SESSION_INVALID);
    }

    const user = await this.dataSource.getRepository(DentistUser).findOneBy({ id: session.userId });
    if (!user || !user.active) {
      throw new UnauthorizedException(SESSION_INVALID);
    }

    if (now.getTime() - session.lastActivityAt.getTime() >= ACTIVITY_WRITE_INTERVAL_MS) {
      await sessions.update(session.id, { lastActivityAt: now });
    }
    return { sessionId: session.id, user };
  }

  async logout(auth: AuthContext, ctx: RequestContext): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await manager.update(AuthSession, auth.sessionId, { revokedAt: this.now() });
      await this.audit.record(
        {
          actorKind: 'dentist',
          actorUserId: auth.user.id,
          entityType: 'auth_session',
          entityId: auth.sessionId,
          action: 'logout',
        },
        ctx,
        manager,
      );
    });
  }

  /**
   * Cambia la contraseña y cierra las demás sesiones abiertas del dentista.
   *
   * Verificar la contraseña actual es otro camino para adivinarla (F7 · API2): comparte el
   * contador y el bloqueo del login. Al llegar al tope se bloquea la cuenta y se cierran TODAS
   * las sesiones, incluida la que intenta (quien la robó no sigue adentro). Como en el login,
   * el error se lanza después de confirmar la transacción para no deshacer el conteo.
   */
  async changePassword(
    auth: AuthContext,
    currentPassword: string,
    newPassword: string,
    ctx: RequestContext,
  ): Promise<void> {
    if (currentPassword === newPassword) {
      throw new BadRequestException('La nueva contraseña debe ser distinta de la actual.');
    }
    const outcome = await this.changePasswordTransaction(auth, currentPassword, newPassword, ctx);
    if (outcome === 'invalid') {
      throw new BadRequestException(WRONG_CURRENT_PASSWORD);
    }
    if (outcome === 'locked') {
      throw new HttpException(ACCOUNT_LOCKED, HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private changePasswordTransaction(
    auth: AuthContext,
    currentPassword: string,
    newPassword: string,
    ctx: RequestContext,
  ): Promise<'ok' | 'invalid' | 'locked'> {
    return this.dataSource.transaction(async (manager) => {
      const user = await manager
        .getRepository(DentistUser)
        .createQueryBuilder('u')
        .addSelect('u.passwordHash')
        .where('u.id = :id', { id: auth.user.id })
        .setLock('pessimistic_write')
        .getOneOrFail();

      const now = this.now();
      if (user.lockedUntil && user.lockedUntil > now) {
        return 'locked' as const;
      }

      if (!(await verifyPassword(user.passwordHash, currentPassword))) {
        const attempts = user.failedAttempts + 1;
        const locks = attempts >= LOGIN_MAX_FAILED_ATTEMPTS;
        await manager.update(DentistUser, user.id, {
          failedAttempts: locks ? 0 : attempts,
          lockedUntil: locks ? new Date(now.getTime() + LOGIN_LOCK_MINUTES * MINUTE) : null,
        });
        if (locks) {
          // Probable sesión robada: el bloqueo vale en todas partes, también en orígenes conocidos.
          await manager.query('DELETE FROM dentist_known_origin WHERE user_id = $1', [user.id]);
          await manager
            .createQueryBuilder()
            .update(AuthSession)
            .set({ revokedAt: now })
            .where('user_id = :userId AND revoked_at IS NULL', { userId: user.id })
            .execute();
        }
        await this.audit.record(
          {
            actorKind: 'dentist',
            actorUserId: user.id,
            entityType: 'dentist_user',
            entityId: user.id,
            action: locks ? 'account_locked' : 'password_change_failed',
            after: { failedAttempts: attempts },
          },
          ctx,
          manager,
        );
        return locks ? ('locked' as const) : ('invalid' as const);
      }

      await manager.update(DentistUser, user.id, {
        passwordHash: await hashPassword(newPassword),
        mustChangePassword: false,
        failedAttempts: 0,
        lockedUntil: null,
      });
      await manager
        .createQueryBuilder()
        .update(AuthSession)
        .set({ revokedAt: this.now() })
        .where('user_id = :userId AND id <> :sessionId AND revoked_at IS NULL', {
          userId: user.id,
          sessionId: auth.sessionId,
        })
        .execute();
      await this.audit.record(
        {
          actorKind: 'dentist',
          actorUserId: user.id,
          entityType: 'dentist_user',
          entityId: user.id,
          action: 'password_changed',
        },
        ctx,
        manager,
      );
      return 'ok' as const;
    });
  }
}
