import { formatCentsAsBs, type PublicTreatment } from '@sistema-dental/contracts';
import Image from 'next/image';
import Link from 'next/link';
import heroImage from '@/assets/portal/hero.webp';
import chairImage from '@/assets/portal/treatment-chair.webp';
import howWeWorkImage from '@/assets/portal/how-we-work.webp';
import locationImage from '@/assets/portal/location.webp';
import styles from '@/app/home.module.css';
import { DepositTicket } from './DepositTicket';
import { Icon, TrustIcon, type TrustIconName } from './icons';
import { WhatsappIcon } from './WhatsappIcon';

/*
 * Secciones de la portada. Composición inspirada en la referencia visual
 * (`docs/referencia/lumina-dental`), con la marca y los datos reales de la clínica: nada de
 * especialidades, horarios ni cupos inventados. Las fotos son de stock (Pexels) y se rotulan
 * como ilustrativas.
 */

const PHOTO_TAG = 'IMAGEN ILUSTRATIVA';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function Hero({
  depositCents,
  whatsapp,
  slogan,
  heroImage: customHero,
}: {
  depositCents: number | null;
  whatsapp: string | null;
  /** Eslogan de Configuración (o el por defecto) y su parte destacada en cursiva. */
  slogan: { main: string; highlight: string | null };
  /** Foto de portada propia de la clínica, o null para la foto ilustrativa del sitio. */
  heroImage: string | null;
}) {
  return (
    <section id="inicio" className={styles.hero} aria-labelledby="titulo">
      <div className={styles.heroCopy}>
        <p className={styles.eyebrow}>CONSULTORIO DENTAL</p>
        <h1 id="titulo" className={styles.heroTitle}>
          {slogan.main}
          {slogan.highlight ? (
            <>
              {' '}
              <em>{slogan.highlight}</em>
            </>
          ) : null}
        </h1>
        <p className={styles.heroLead}>
          Consultas de 45 minutos, con tratamientos explicados con claridad. Elige tu horario en
          línea o escríbenos cuando quieras.
        </p>
        <div className={styles.heroActions}>
          <a className={styles.buttonOutline} href="#tratamientos">
            Ver tratamientos
          </a>
          {whatsapp ? (
            <a
              className={styles.buttonPine}
              href={whatsapp}
              target="_blank"
              rel="noopener noreferrer"
            >
              <WhatsappIcon />
              Escribir por WhatsApp
            </a>
          ) : null}
        </div>
      </div>

      <div className={styles.heroWindow}>
        <figure className={styles.heroPhoto}>
          {customHero ? (
            // Foto real del consultorio, cargada por la doctora: sin el rótulo de ilustrativa.
            <Image
              src={customHero}
              alt="Foto del consultorio Renovando Sonrisas."
              fill
              priority
              unoptimized
              sizes="(min-width: 1024px) 520px, 100vw"
              className={styles.cover}
            />
          ) : (
            <>
              <Image
                src={heroImage}
                alt="Sala de tratamiento luminosa con sillón dental y mobiliario blanco."
                fill
                priority
                placeholder="blur"
                sizes="(min-width: 1024px) 520px, 100vw"
                className={styles.cover}
              />
              <figcaption className={styles.photoTag}>{PHOTO_TAG}</figcaption>
            </>
          )}
        </figure>
        {depositCents !== null ? (
          <div className={styles.heroTicket}>
            <DepositTicket depositCents={depositCents} />
          </div>
        ) : null}
      </div>
    </section>
  );
}

const TRUST_ITEMS: ReadonlyArray<{ icon: TrustIconName; title: string; text: string }> = [
  { icon: 'clock', title: 'Consultas de 45 minutos', text: 'Tiempo para atenderte sin apuro.' },
  { icon: 'calendar', title: 'Eliges día y hora', text: 'Ves los horarios libres y reservas.' },
  { icon: 'message', title: 'Tratamientos explicados', text: 'Sabes qué se hará y por qué.' },
  { icon: 'phone', title: 'Contacto directo', text: 'Resolvemos tus dudas por WhatsApp.' },
];

export function TrustStrip() {
  return (
    <section className={styles.trust} aria-label="Cómo atendemos">
      <ul className={styles.trustList}>
        {TRUST_ITEMS.map((item) => (
          <li key={item.title}>
            <span className={styles.trustIcon}>
              <TrustIcon name={item.icon} />
            </span>
            <div>
              <p className={styles.trustTitle}>{item.title}</p>
              <p className={styles.trustText}>{item.text}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function TreatmentsSection({ treatments }: { treatments: PublicTreatment[] | null }) {
  const [main, ...rest] = treatments ?? [];

  return (
    <section id="tratamientos" className={styles.section} aria-labelledby="trat">
      <div className={styles.sectionHead}>
        <div>
          <p className={styles.sectionLabel}>TRATAMIENTOS</p>
          <h2 id="trat" className={styles.sectionTitle}>
            Tratamientos que realizamos
          </h2>
        </div>
        <p className={styles.sectionIntro}>
          Elige el que necesitas al reservar. Cada consulta dura 45 minutos.
        </p>
      </div>

      {treatments === null ? (
        <p className={styles.notice} role="alert">
          No pudimos cargar los tratamientos en este momento. Intente más tarde.
        </p>
      ) : !main ? (
        <p className={styles.sectionIntro}>Pronto publicaremos nuestros tratamientos.</p>
      ) : (
        <div className={styles.treatmentsGrid}>
          <article className={styles.featured}>
            <Image
              src={chairImage}
              alt=""
              fill
              sizes="(min-width: 1024px) 40vw, 100vw"
              className={styles.featuredPhoto}
            />
            <p className={styles.featuredKicker}>01 · PARA EMPEZAR</p>
            <h3 className={styles.featuredTitle}>{main.name}</h3>
            {main.description ? <p className={styles.featuredText}>{main.description}</p> : null}
            <Link className={styles.buttonMint} href="/reservar">
              Reservar cita <Icon name="arrowRight" size={14} />
            </Link>
          </article>

          {rest.length > 0 ? (
            <ul className={styles.moreList}>
              {rest.map((t, i) => (
                <li key={t.id} className={styles.moreRow}>
                  <span className={styles.moreNumber} aria-hidden="true">
                    {pad(i + 2)}
                  </span>
                  <div className={styles.moreBody}>
                    <h3 className={styles.moreName}>{t.name}</h3>
                    {t.description ? <p className={styles.moreText}>{t.description}</p> : null}
                  </div>
                  <Link
                    className={styles.roundLink}
                    href="/reservar"
                    aria-label={`Reservar: ${t.name}`}
                  >
                    <Icon name="arrowRight" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
    </section>
  );
}

export function BookingSteps({ depositCents }: { depositCents: number | null }) {
  const steps = [
    { title: 'Servicio', text: 'Elige el tratamiento que necesitas.' },
    { title: '¿Primera vez?', text: 'Cuéntanos si ya te atendiste con nosotros.' },
    { title: 'Tus datos', text: 'Nombre y celular, sin crear una cuenta.' },
    { title: 'Día y hora', text: 'Solo ves horarios libres, desde mañana.' },
    {
      title: 'Anticipo',
      text:
        depositCents !== null
          ? `Pagas Bs ${formatCentsAsBs(depositCents)} por QR. Tu horario queda apartado 8 minutos.`
          : 'Pagas el anticipo por QR. Tu horario queda apartado 8 minutos.',
    },
  ];

  return (
    <section id="como-reservar" className={styles.band} aria-labelledby="reservar-titulo">
      <div className={styles.section}>
        <div className={styles.sectionHead}>
          <div>
            <p className={styles.sectionLabel}>RESERVA EN LÍNEA</p>
            <h2 id="reservar-titulo" className={styles.sectionTitle}>
              Reserva tu cita en cinco pasos.
            </h2>
          </div>
          <p className={styles.sectionIntro}>
            Desde el celular o la computadora. El dentista confirma tu cita al revisar el pago.
          </p>
        </div>
        <ol className={styles.steps}>
          {steps.map((step, i) => (
            <li key={step.title} className={styles.step}>
              <span className={styles.stepNumber} aria-hidden="true">
                {pad(i + 1)}
              </span>
              <h3 className={styles.stepTitle}>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
        <Link className={styles.buttonAccent} href="/reservar">
          Reservar cita <Icon name="arrowRight" size={14} />
        </Link>
      </div>
    </section>
  );
}

export function HowWeWork() {
  const principles = [
    {
      title: 'Un solo anticipo',
      text: 'El mismo para todas las consultas. Se paga por QR para confirmar tu cita.',
    },
    {
      title: 'Tu horario, respetado',
      text: 'Cada consulta tiene su propia franja de 45 minutos.',
    },
    {
      title: 'Tu historia, en orden',
      text: 'Lo que se hace en cada consulta queda registrado en tu historia clínica.',
    },
    {
      title: 'Tus citas a mano',
      text: 'En «Mis consultas» ves tus reservas con tu nombre y celular.',
    },
  ];

  return (
    <section id="como-atendemos" className={styles.experience} aria-labelledby="atendemos">
      <div className={styles.experienceCopy}>
        <p className={styles.sectionLabel}>CÓMO ATENDEMOS</p>
        <h2 id="atendemos" className={styles.sectionTitle}>
          Claridad <em>antes</em> de cada tratamiento.
        </h2>
        <dl className={styles.principles}>
          {principles.map((p) => (
            <div key={p.title}>
              <dt>
                <Icon name="check" size={14} />
                {p.title}
              </dt>
              <dd>{p.text}</dd>
            </div>
          ))}
        </dl>
      </div>
      <figure className={styles.experiencePhoto}>
        <Image
          src={howWeWorkImage}
          alt="Manos con guantes sostienen un espejo dental sobre una bandeja de instrumental ordenado."
          fill
          sizes="(min-width: 1024px) 420px, 100vw"
          className={styles.cover}
        />
        <figcaption className={styles.photoTag}>{PHOTO_TAG}</figcaption>
      </figure>
    </section>
  );
}

export function LocationContact({
  address,
  whatsapp,
}: {
  address: string | null;
  whatsapp: string | null;
}) {
  const maps = address
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
    : null;

  return (
    <section id="contacto" className={styles.contactWrap} aria-labelledby="cont">
      <div className={styles.contactCard}>
        <div className={styles.contactCopy}>
          <p className={styles.sectionLabelOnDark}>CONTACTO Y UBICACIÓN</p>
          <h2 id="cont" className={styles.contactTitle}>
            Te esperamos con la hora reservada.
          </h2>
          <dl className={styles.contactList}>
            <div>
              <dt>DIRECCIÓN</dt>
              <dd>
                {address ?? 'Escríbenos por WhatsApp y te indicamos cómo llegar.'}
                {maps ? (
                  <>
                    {' '}
                    <a href={maps} target="_blank" rel="noopener noreferrer">
                      Cómo llegar
                    </a>
                  </>
                ) : null}
              </dd>
            </div>
            <div>
              <dt>WHATSAPP</dt>
              <dd>
                {whatsapp
                  ? 'Escríbenos para consultar horarios o resolver cualquier duda.'
                  : 'Pronto publicaremos nuestro medio de contacto.'}
              </dd>
            </div>
          </dl>
          <div className={styles.heroActions}>
            <Link className={styles.buttonMint} href="/reservar">
              Reservar cita
            </Link>
            {whatsapp ? (
              <a
                className={styles.buttonOnDark}
                href={whatsapp}
                target="_blank"
                rel="noopener noreferrer"
              >
                <WhatsappIcon />
                Escribir por WhatsApp
              </a>
            ) : null}
          </div>
        </div>
        <figure className={styles.contactPhoto}>
          <Image
            src={locationImage}
            alt="Pasillo interior de tonos cálidos con puertas de vidrio y una planta."
            fill
            sizes="(min-width: 1024px) 380px, 100vw"
            className={styles.cover}
          />
          <figcaption className={styles.photoTag}>{PHOTO_TAG}</figcaption>
        </figure>
      </div>
    </section>
  );
}
