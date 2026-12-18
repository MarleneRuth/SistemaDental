'use client';

import {
  isSafeAssistantHref,
  type AssistantCard,
  type AssistantReply,
  type AssistantStatus,
} from '@sistema-dental/contracts';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import styles from '@/app/portal.module.css';
import { ApiError, apiFetch } from '@/lib/api-client';
import {
  MAX_MESSAGE_LENGTH,
  QUICK_REPLIES,
  WELCOME,
  reply,
  type ChatContext,
  type ChatLink,
} from './rules';

interface Message {
  id: number;
  from: 'bot' | 'user';
  text: string;
  links?: ChatLink[];
  cards?: AssistantCard[];
}

/** `rules`: chat por reglas en el navegador (como siempre). `ai`: asistente con IA (V-34). */
type Mode = 'checking' | 'rules' | 'ai';

export const AI_WELCOME =
  'Hola, soy el asistente con IA de Renovando Sonrisas. Pregúntame por tratamientos, precios, días u horarios libres. No hago diagnósticos.';

/** Solo se dibujan enlaces que pasan la lista blanca (`/reservar` o WhatsApp). */
function safeLinks(links: ChatLink[] | undefined): ChatLink[] {
  return (links ?? []).filter((link) => isSafeAssistantHref(link.href));
}

function safeCards(cards: AssistantCard[] | undefined): AssistantCard[] {
  return (cards ?? []).map((card) => ({
    ...card,
    actions: card.actions.filter((action) => isSafeAssistantHref(action.href)),
  }));
}

function ChatAnchor({ link }: { link: ChatLink }) {
  return link.external ? (
    <a className={styles.chatLink} href={link.href} target="_blank" rel="noopener noreferrer">
      {link.label}
    </a>
  ) : (
    <a className={styles.chatLink} href={link.href}>
      {link.label}
    </a>
  );
}

/**
 * Chat del portal (T-18). Por defecto responde por reglas en el navegador: lo que se escribe no
 * se envía ni se guarda. Si la API tiene encendido el asistente con IA (V-34, PROPUESTA;
 * `GET /assistant` responde 200), las preguntas van a la API, que primero aplica las mismas
 * reglas (urgencias y diagnósticos nunca llegan al modelo) y si el modelo falla responde por
 * reglas. Ante cualquier error de red o de la API, el chat vuelve a las reglas del navegador.
 *
 * Todo lo que llega se dibuja como texto (React no interpreta HTML) y solo se muestran enlaces de
 * `/reservar` o WhatsApp. Panel no modal: Escape lo cierra y el foco vuelve al botón que lo abrió.
 */
export function ChatWidget({ context }: { context: ChatContext }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('checking');
  const [status, setStatus] = useState<AssistantStatus | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [waiting, setWaiting] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);
  const sessionId = useRef<string | undefined>(undefined);
  const checked = useRef(false);

  // Al abrir por primera vez se pregunta si el asistente con IA está encendido.
  useEffect(() => {
    if (!open || checked.current) {
      return;
    }
    checked.current = true;
    let active = true;
    apiFetch<AssistantStatus>('/assistant')
      .then((res) => {
        if (!active) return;
        if (res?.enabled === true) {
          setStatus(res);
          setMode('ai');
          setMessages([{ id: 0, from: 'bot', text: AI_WELCOME }]);
        } else {
          setMode('rules');
          setMessages([{ id: 0, from: 'bot', text: WELCOME }]);
        }
      })
      .catch(() => {
        if (!active) return;
        setMode('rules');
        setMessages([{ id: 0, from: 'bot', text: WELCOME }]);
      });
    return () => {
      active = false;
    };
  }, [open]);

  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
    } else if (wasOpen.current) {
      // El botón se vuelve a dibujar al cerrar: el foco vuelve a él después.
      toggleRef.current?.focus();
    }
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [messages, waiting]);

  const maxLength = mode === 'ai' && status ? status.maxMessageChars : MAX_MESSAGE_LENGTH;

  function close() {
    setOpen(false);
  }

  function push(...items: Omit<Message, 'id'>[]) {
    setMessages((current) => [...current, ...items.map((m) => ({ ...m, id: nextId.current++ }))]);
  }

  function answerWithRules(text: string) {
    const answer = reply(text, context);
    push({ from: 'bot', text: answer.text, links: answer.links });
  }

  async function send(text: string) {
    const clean = text.trim().slice(0, maxLength);
    if (!clean || waiting || mode === 'checking') {
      return;
    }
    setDraft('');
    push({ from: 'user', text: clean });
    if (mode !== 'ai') {
      answerWithRules(clean);
      return;
    }
    setWaiting(true);
    try {
      const res = await apiFetch<AssistantReply>('/assistant/messages', {
        method: 'POST',
        body: { text: clean, ...(sessionId.current ? { sessionId: sessionId.current } : {}) },
      });
      sessionId.current = res.sessionId;
      push({
        from: 'bot',
        text: typeof res.text === 'string' ? res.text : '',
        links: safeLinks(res.links),
        cards: safeCards(res.cards),
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        push({
          from: 'bot',
          text: error.messages.join(' '),
          links: safeLinks(
            context.whatsappUrl
              ? [{ label: 'Escribir por WhatsApp', href: context.whatsappUrl, external: true }]
              : [],
          ),
        });
      } else {
        answerWithRules(clean);
      }
    } finally {
      setWaiting(false);
      inputRef.current?.focus();
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(draft);
  }

  if (!open) {
    return (
      <button
        ref={toggleRef}
        type="button"
        className={styles.chatToggle}
        aria-expanded="false"
        aria-controls={`${id}-panel`}
        onClick={() => setOpen(true)}
      >
        Chat de ayuda
      </button>
    );
  }

  return (
    <section
      id={`${id}-panel`}
      className={styles.chatPanel}
      role="dialog"
      aria-modal="false"
      aria-labelledby={`${id}-title`}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          close();
        }
      }}
    >
      <div className={styles.chatHead}>
        <h2 id={`${id}-title`}>Chat de ayuda</h2>
        <button
          type="button"
          className={styles.chatClose}
          aria-label="Cerrar el chat"
          onClick={close}
        >
          ×
        </button>
      </div>
      {mode === 'ai' && status ? (
        <p className={styles.chatAiNotice} role="note">
          {status.notice}
        </p>
      ) : null}
      <div
        ref={logRef}
        className={styles.chatLog}
        role="log"
        aria-live="polite"
        aria-label="Conversación"
        aria-busy={waiting || mode === 'checking'}
      >
        {messages.map((message) => (
          <div
            key={message.id}
            className={`${styles.msg} ${message.from === 'bot' ? styles.msgBot : styles.msgUser}`}
          >
            {message.text}
            {message.cards && message.cards.length > 0 ? (
              <ul className={styles.chatCards} aria-label="Opciones">
                {message.cards.map((card, index) => (
                  <li key={`${card.title}-${index}`} className={styles.chatCard}>
                    <h3>{card.title}</h3>
                    {card.subtitle ? <p className={styles.chatCardSub}>{card.subtitle}</p> : null}
                    {card.text ? <p>{card.text}</p> : null}
                    {card.actions.length > 0 ? (
                      <div className={styles.msgLinks}>
                        {card.actions.map((action) => (
                          <ChatAnchor key={action.href} link={action} />
                        ))}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            {message.links && message.links.length > 0 ? (
              <div className={styles.msgLinks}>
                {message.links.map((link) => (
                  <ChatAnchor key={link.href} link={link} />
                ))}
              </div>
            ) : null}
          </div>
        ))}
        {waiting ? (
          <div className={`${styles.msg} ${styles.msgBot} ${styles.chatTyping}`}>Escribiendo…</div>
        ) : null}
      </div>
      <div className={styles.quick} role="group" aria-label="Atajos">
        {QUICK_REPLIES.map((quick) => (
          <button
            key={quick}
            type="button"
            disabled={waiting || mode === 'checking'}
            onClick={() => void send(quick)}
          >
            {quick}
          </button>
        ))}
      </div>
      {mode === 'ai' ? null : (
        <p className={styles.chatNote}>
          Respuestas automáticas. No compartas datos personales aquí.
        </p>
      )}
      <form className={styles.chatForm} onSubmit={handleSubmit}>
        <label htmlFor={`${id}-input`} style={{ position: 'absolute', left: -9999 }}>
          Escribe tu pregunta
        </label>
        <input
          ref={inputRef}
          id={`${id}-input`}
          value={draft}
          maxLength={maxLength}
          autoComplete="off"
          placeholder="Escribe tu pregunta"
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" disabled={waiting || mode === 'checking'}>
          Enviar
        </button>
      </form>
    </section>
  );
}
