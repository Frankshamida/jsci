'use client';

// The hero's "Ask Joy" bar, made to look like an AI prompt: a gold light
// circles the rim, the church logo sits in a circle with a gold light turning
// round it and a soft ripple, and the placeholder types out questions people
// ask (no "Ask Joy:" in front - the button already says it). The button
// carries an AI sparkle; a light sweeps across it every few seconds. While
// Joy is answering, a second, faster light runs round the rim and the button
// shows three dots.
//
// The typing placeholder writes straight to the input's attribute through a
// ref, so it never re-renders the homepage. It pauses when the bar is off
// screen, the tab is hidden, or someone has typed, and it does not run at all
// for people who asked for reduced motion. Styles: .hp-hero-ask / .hp-joy in
// app/home.css.

import { useEffect, useRef, useState } from 'react';

const QUESTIONS = [
  'When is Sunday worship?',
  'How can I join a ministry?',
  "What's happening this week?",
  'How do I give online?',
  "Where can I watch last Sunday's service?",
];

function JoyOrb() {
  return (
    <span className="hp-joy-orb" aria-hidden="true">
      <i className="hp-joy-track" />
      <i className="hp-joy-ring" />
      <i className="hp-joy-pulse" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/assets/LOGO.png" alt="" />
    </span>
  );
}

function Sparkle() {
  return (
    <svg className="hp-joy-spark" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M11 2.5c.95 5 2.5 6.55 7.5 7.5-5 .95-6.55 2.5-7.5 7.5-.95-5-2.5-6.55-7.5-7.5 5-.95 6.55-2.5 7.5-7.5z" />
      <path className="hp-joy-spark-2" d="M19.5 15c.35 1.75.95 2.35 2.7 2.7-1.75.35-2.35.95-2.7 2.7-.35-1.75-.95-2.35-2.7-2.7 1.75-.35 2.35-.95 2.7-2.7z" />
    </svg>
  );
}

export default function HeroAskJoy({ onAsk, thinking = false }) {
  const [q, setQ] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    const el = inputRef.current;
    if (!el || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    // Start on the full first question (the placeholder the server rendered),
    // hold it, then rub it out and type the next one.
    let i = 0;
    let c = QUESTIONS[0].length;
    let dir = -1;
    let hold = 42;
    let onScreen = true;
    const io = 'IntersectionObserver' in window
      ? new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; })
      : null;
    io?.observe(el);
    const timer = setInterval(() => {
      if (!onScreen || document.hidden || el.value) return;
      if (hold > 0) { hold -= 1; return; }
      const s = QUESTIONS[i];
      c += dir > 0 ? 1 : -2;
      if (dir > 0 && c >= s.length) { c = s.length; dir = -1; hold = 42; }
      else if (dir < 0 && c <= 0) { c = 0; dir = 1; i = (i + 1) % QUESTIONS.length; hold = 6; }
      el.placeholder = QUESTIONS[i].slice(0, c) + (c < QUESTIONS[i].length ? '▏' : '');
    }, 60);
    return () => { clearInterval(timer); io?.disconnect(); };
  }, []);

  const submit = (e) => {
    e.preventDefault();
    const text = q.trim();
    onAsk(text);
    if (text) setQ('');
  };

  return (
    <div className="hp-hero-ask">
      <span className="hp-joy-glow" aria-hidden="true" />
      <form
        className="hp-joy"
        data-state={thinking ? 'thinking' : undefined}
        onSubmit={submit}
        role="search"
        aria-busy={thinking || undefined}
      >
        <div className="hp-joy-in">
          <JoyOrb />
          <input
            ref={inputRef}
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={QUESTIONS[0]}
            aria-label="Ask Joy, our AI assistant, a question"
            maxLength={300}
            autoComplete="off"
          />
          <button type="submit" aria-label={thinking ? 'Joy is answering' : undefined}>
            <span className="hp-joy-lbl"><Sparkle />Ask Joy</span>
            <span className="hp-joy-dots" aria-hidden="true"><i /><i /><i /></span>
          </button>
        </div>
      </form>
    </div>
  );
}
