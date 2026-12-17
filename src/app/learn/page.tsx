'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useTransitionRouter } from 'next-view-transitions';
import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight, Check, GraduationCap, BookOpen, Trophy, RefreshCw, Settings, Plus, Trash2, X } from 'lucide-react';
import { type NamazWord, DEFAULT_WORDS, WORDS_KEY, PROGRESS_KEY, type ProgressMap, loadWords, saveWords } from '@/lib/namaz-words';

function shuffle<T>(arr: T[]): T[] {
  return [...arr].sort(() => Math.random() - 0.5);
}

const EMPTY_FORM = { arabic: '', transliteration: '', german: '', urdu: '', section: 'niyyat', sectionLabel: 'Niyyat' };

export default function LearnPage() {
  const router = useTransitionRouter();
  const [words, setWords] = useState<NamazWord[]>([]);
  const [section, setSection] = useState('niyyat');
  const [mode, setMode] = useState<'learn' | 'quiz' | 'manage'>('learn');
  const [progress, setProgress] = useState<ProgressMap>({});

  // Learn mode
  const [cardIndex, setCardIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [celebrating, setCelebrating] = useState(false);

  // Swipe tracking
  const swipeStartX = useRef(0);
  const swipeStartTime = useRef(0);

  // Ziel fuer den Sprung von der Abschnitts-Kachel direkt zu den
  // Lernkarten/zum Quiz, statt an gut zehn Kacheln vorbei scrollen zu
  // muessen, um ueberhaupt etwas zum Lernen zu sehen.
  const modeTabsRef = useRef<HTMLDivElement>(null);
  const selectSection = (sec: string) => {
    setSection(sec);
    requestAnimationFrame(() => {
      modeTabsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  // Quiz mode
  const [quizWords, setQuizWords] = useState<NamazWord[]>([]);
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizOptions, setQuizOptions] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [shakingOption, setShakingOption] = useState<string | null>(null);
  const [quizScore, setQuizScore] = useState({ correct: 0, total: 0 });
  const [quizDone, setQuizDone] = useState(false);

  // Manage mode
  const [showAddForm, setShowAddForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  useEffect(() => {
    const loaded = loadWords();
    setWords(loaded);
    try {
      const saved = localStorage.getItem(PROGRESS_KEY);
      if (saved) setProgress(JSON.parse(saved));
    } catch {}
  }, []);

  const sections = [...new Map(words.map(w => [w.section, w.sectionLabel])).entries()];
  const sectionWords = words.filter(w => w.section === section);
  const currentCard = sectionWords[cardIndex] ?? sectionWords[0];

  const saveProgress = (updated: ProgressMap) => {
    setProgress(updated);
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(updated)); } catch {}
  };

  const markLearned = () => {
    if (!currentCard) return;
    const prev = progress[currentCard.id] ?? { learned: false, correct: 0, wrong: 0 };
    const updated = { ...progress, [currentCard.id]: { ...prev, learned: true } };
    saveProgress(updated);
    const allDone = sectionWords.every(w => (updated[w.id]?.learned || w.id === currentCard.id));
    if (allDone && !celebrating) {
      setCelebrating(true);
      setTimeout(() => setCelebrating(false), 900);
    }
  };

  const handleCardSwipe = (e: React.PointerEvent) => {
    const dx = e.clientX - swipeStartX.current;
    const dt = Date.now() - swipeStartTime.current;
    const velocity = Math.abs(dx) / dt;
    if (Math.abs(dx) < 12 && dt < 300) {
      setRevealed(v => !v);
    } else if ((dx < -40 || velocity > 0.3) && dx < 0 && cardIndex < sectionWords.length - 1) {
      setCardIndex(i => i + 1); setRevealed(false);
    } else if ((dx > 40 || velocity > 0.3) && dx > 0 && cardIndex > 0) {
      setCardIndex(i => i - 1); setRevealed(false);
    }
  };

  useEffect(() => { setCardIndex(0); setRevealed(false); }, [section]);

  const buildQuizOptions = useCallback((word: NamazWord) => {
    // pull wrong options from all words if section pool is too small
    const pool = shuffle(words.filter(w => w.id !== word.id)).slice(0, 3);
    const opts = shuffle([word.german, ...pool.map(w => w.german)]);
    setQuizOptions(opts);
  }, [words]);

  const startQuiz = useCallback(() => {
    if (sectionWords.length < 2) return;
    const shuffled = shuffle(sectionWords);
    setQuizWords(shuffled);
    setQuizIndex(0);
    setSelected(null);
    setQuizScore({ correct: 0, total: 0 });
    setQuizDone(false);
    buildQuizOptions(shuffled[0]);
  }, [sectionWords, buildQuizOptions]);

  useEffect(() => {
    if (mode === 'quiz') startQuiz();
  }, [mode, section]);

  const handleAnswer = (option: string) => {
    if (selected !== null) return;
    setSelected(option);
    const word = quizWords[quizIndex];
    const isCorrect = option === word.german;
    if (!isCorrect) {
      setShakingOption(option);
      setTimeout(() => setShakingOption(null), 400);
    }
    setQuizScore(s => ({ correct: s.correct + (isCorrect ? 1 : 0), total: s.total + 1 }));
    const prev = progress[word.id] ?? { learned: false, correct: 0, wrong: 0 };
    saveProgress({ ...progress, [word.id]: {
      learned: isCorrect || prev.learned,
      correct: prev.correct + (isCorrect ? 1 : 0),
      wrong: prev.wrong + (isCorrect ? 0 : 1),
    }});
  };

  const nextQuiz = () => {
    if (quizIndex + 1 >= quizWords.length) { setQuizDone(true); return; }
    const next = quizIndex + 1;
    setQuizIndex(next);
    setSelected(null);
    buildQuizOptions(quizWords[next]);
  };

  const handleAddWord = () => {
    if (!form.arabic.trim() || !form.german.trim()) return;
    const newWord: NamazWord = {
      id: `custom_${Date.now()}`,
      section: form.section,
      sectionLabel: form.sectionLabel || form.section,
      wordNum: words.filter(w => w.section === form.section).length + 1,
      arabic: form.arabic.trim(),
      transliteration: form.transliteration.trim(),
      german: form.german.trim(),
      urdu: form.urdu.trim(),
    };
    const updated = [...words, newWord];
    setWords(updated);
    saveWords(updated);
    setForm(EMPTY_FORM);
    setShowAddForm(false);
  };

  const handleDeleteWord = (id: string) => {
    const updated = words.filter(w => w.id !== id);
    setWords(updated);
    saveWords(updated);
  };

  const resetToDefaults = () => {
    setWords(DEFAULT_WORDS);
    saveWords(DEFAULT_WORDS);
  };

  const learnedCount = sectionWords.filter(w => progress[w.id]?.learned).length;
  const currentQuizWord = quizWords[quizIndex];
  const correctAnswer = currentQuizWord?.german ?? '';

  return (
    <main className="min-h-screen flex flex-col p-5 pt-safe pb-28" style={{ background: 'var(--app-bg)' }}>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => router.push('/')}>
            <ChevronLeft className="h-6 w-6" style={{ color: 'var(--app-text2)' }} />
          </Button>
          <div>
            <h1 className="text-xl font-extrabold" style={{ color: 'var(--app-text)' }}>Namaz Lernen</h1>
            <p className="text-xs" style={{ color: 'var(--app-text3)' }}>Wort für Wort</p>
          </div>
        </div>
        <button
          onClick={() => setMode(mode === 'manage' ? 'learn' : 'manage')}
          className="w-10 h-10 rounded-xl flex items-center justify-center active:scale-[0.97] transition-transform"
          style={{
            background: mode === 'manage' ? 'var(--app-text)' : 'var(--app-surface2)',
            border: '1px solid var(--app-border)',
            touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent',
          }}
        >
          <Settings size={18} style={{ color: mode === 'manage' ? 'var(--app-bg)' : 'var(--app-text2)' }} />
        </button>
      </div>

      {mode !== 'manage' && (
        <>
          {/* Abschnitts-Uebersicht als Mosaik statt einer scrollenden Reihe
              gleich grosser Pillen - Kachelgroesse richtet sich nach der
              tatsaechlichen Wortanzahl (lange Abschnitte wie Al-Fatiha/
              Taschahud volle Breite, die Drei-Wort-Abschnitte klein).
              Antippen waehlt den Abschnitt UND springt direkt zu den
              Lernkarten darunter (siehe modeTabsRef) - eine fruehere
              Wortvorschau direkt in der Kachel liess andere Kacheln in
              derselben Reihe (Grid-Zeilen werden gleich hoch) leer und
              gestreckt wirken, ohne dass man dadurch naeher an die
              eigentlichen Karten kam.

              grid-flow-row-dense: ohne das laesst CSS Grid ein zu grosses
              Element (z.B. die volle Breite von Al-Fatiha), das nicht mehr
              in die restliche Zeile passt, komplett in eine neue Zeile
              springen - die vorherige Zeile bleibt dann mit nur einer
              einzelnen kleinen Kachel und sichtbar leeren Zellen daneben
              stehen, statt dass spaetere, kleinere Kacheln die Luecke
              auffuellen. */}
          <div className="grid grid-cols-4 gap-2.5 mb-4 grid-flow-row-dense">
            {sections.map(([sec, label]) => {
              const sw = words.filter(w => w.section === sec);
              const learnedCount = sw.filter(w => progress[w.id]?.learned).length;
              const isActive = section === sec;
              const done = sw.length > 0 && learnedCount === sw.length;
              /* Vier statt drei Stufen: vorher lagen z.B. Al-Ichlaas (12
                 Woerter) und Tahmied (8) als gleich breite col-span-2
                 nebeneinander, obwohl deren Inhalt sich deutlich
                 unterscheidet - eine zusaetzliche Stufe gibt dem laengeren
                 Abschnitt mehr Platz, statt alles zwischen 5 und 17
                 Woertern pauschal auf 50% zu kappen. */
              const span = sw.length >= 18 ? 'col-span-4' : sw.length >= 10 ? 'col-span-3' : sw.length >= 5 ? 'col-span-2' : 'col-span-1';
              const isSmall = span === 'col-span-1';
              const firstLetter = sw[0]?.arabic?.trim()?.[0] ?? '';
              const ringDeg = sw.length ? (learnedCount / sw.length) * 360 : 0;

              return (
                <div
                  key={sec}
                  onClick={() => selectSection(sec)}
                  className={`${span} rounded-2xl p-3 relative overflow-hidden cursor-pointer transition-colors active:scale-[0.97]`}
                  style={{
                    touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent',
                    background: isActive ? 'var(--app-gold-dim)' : 'var(--app-card)',
                    border: `1px solid ${isActive ? 'var(--app-gold)' : 'var(--app-border)'}`,
                  }}
                >
                  {/* Maskierte Hintergrund-Glyphe - dasselbe Motiv in jeder
                      Kachel, zum Rand hin ausgeblendet statt hart abgeschnitten. */}
                  {firstLetter && (
                    <span
                      className="absolute pointer-events-none select-none leading-none"
                      style={{
                        right: -6, bottom: -14, fontSize: isSmall ? 34 : 54,
                        fontFamily: 'var(--font-amiri)', color: 'var(--app-gold)', opacity: 0.1,
                        WebkitMaskImage: 'linear-gradient(135deg, black, transparent 70%)',
                        maskImage: 'linear-gradient(135deg, black, transparent 70%)',
                      }}
                    >
                      {firstLetter}
                    </span>
                  )}

                  <div className="relative z-10 flex items-center justify-between gap-1.5">
                    <span className={`font-extrabold truncate ${isSmall ? 'text-[10px]' : 'text-xs'}`} style={{ color: 'var(--app-text)' }}>
                      {label}
                    </span>
                    {/* Icon-Swap mit Weichzeichner statt hartem Schnitt, sobald
                        der Abschnitt komplett gelernt ist. */}
                    <span className="relative w-5 h-5 shrink-0">
                      <span
                        className="absolute inset-0 flex items-center justify-center rounded-full text-[9px] font-bold transition-all duration-300"
                        style={{
                          background: 'var(--app-surface2)', border: '1.5px solid var(--app-border)', color: 'var(--app-text3)',
                          opacity: done ? 0 : 1, filter: done ? 'blur(5px)' : 'none', transform: done ? 'scale(0.6)' : 'scale(1)',
                        }}
                      >
                        {sw.length}
                      </span>
                      <span
                        className="absolute inset-0 flex items-center justify-center rounded-full text-[10px] font-bold transition-all duration-300"
                        style={{
                          background: 'var(--app-emerald)', color: '#fff',
                          opacity: done ? 1 : 0, filter: done ? 'none' : 'blur(5px)', transform: done ? 'scale(1)' : 'scale(0.6)',
                        }}
                      >
                        ✓
                      </span>
                    </span>
                  </div>

                  <div className="relative z-10 flex items-center gap-1.5 mt-2.5">
                    <div className="relative w-5 h-5 rounded-full shrink-0" style={{ background: `conic-gradient(var(--app-gold) ${ringDeg}deg, var(--app-border) 0deg)` }}>
                      <div className="absolute inset-[3px] rounded-full" style={{ background: isActive ? 'var(--app-gold-dim)' : 'var(--app-card)' }} />
                    </div>
                    <span className="text-[9px] font-bold" style={{ color: 'var(--app-text2)' }}>{learnedCount}/{sw.length}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Mode Tabs */}
          <div ref={modeTabsRef} className="flex gap-2 mb-5 p-1 rounded-2xl" style={{ background: 'var(--app-surface2)', border: '1px solid var(--app-border)', scrollMarginTop: '1rem' }}>
            {([
              { id: 'learn' as const, label: 'Lernen', Icon: BookOpen },
              { id: 'quiz' as const, label: 'Quiz', Icon: GraduationCap },
            ]).map(({ id, label, Icon }) => (
              <button
                key={id}
                onClick={() => setMode(id)}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-bold transition-colors active:scale-[0.97]"
                style={{
                  touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent',
                  background: mode === id ? 'var(--app-card)' : 'transparent',
                  color: mode === id ? 'var(--app-text)' : 'var(--app-text3)',
                  boxShadow: mode === id ? '0 1px 4px rgba(0,0,0,0.10)' : 'none',
                }}
              >
                <Icon size={15} /> {label}
              </button>
            ))}
          </div>
        </>
      )}

      {/* ── LEARN MODE ── */}
      {mode === 'learn' && currentCard && (
        <div className="flex flex-col gap-4">
          {/* Progress dots */}
          <div className="flex justify-center flex-wrap gap-1.5">
            {sectionWords.map((w, i) => (
              <button
                key={w.id}
                onClick={() => { setCardIndex(i); setRevealed(false); }}
                className="rounded-full transition"
                style={{
                  touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent',
                  width: i === cardIndex ? 20 : 8, height: 8,
                  background: progress[w.id]?.learned ? 'var(--app-emerald)' : i === cardIndex ? 'var(--app-gold)' : 'var(--app-border)',
                }}
              />
            ))}
          </div>

          {/* Card with 3D flip + swipe */}
          <div
            className={`rounded-3xl overflow-hidden shadow-lg select-none ${celebrating ? 'animate-section-celebrate' : ''}`}
            style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)', touchAction: 'pan-y', userSelect: 'none' }}
            onPointerDown={e => { swipeStartX.current = e.clientX; swipeStartTime.current = Date.now(); }}
            onPointerUp={handleCardSwipe}
          >
            <div className="px-5 pt-5 pb-3 flex items-center justify-between">
              <span className="text-xs font-bold px-2 py-1 rounded-full"
                style={{ background: 'var(--app-gold-dim)', color: 'var(--app-gold)' }}>
                {currentCard.sectionLabel}, Wort {currentCard.wordNum}
              </span>
              <span className="text-xs font-bold" style={{ color: 'var(--app-text3)' }}>
                {cardIndex + 1}/{sectionWords.length}
              </span>
            </div>

            {/* Flip zone */}
            <div style={{ perspective: '900px' }}>
              <div style={{
                transformStyle: 'preserve-3d',
                transition: 'transform 0.45s cubic-bezier(0.23, 1, 0.32, 1)',
                transform: revealed ? 'rotateY(180deg)' : 'rotateY(0deg)',
                display: 'grid',
              }}>
                {/* Front face */}
                <div style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', gridArea: '1/1' }}>
                  <div className="px-5 pb-4 pt-2 text-center">
                    <p className="leading-loose" style={{ fontFamily: 'var(--font-amiri)', fontSize: '3rem', direction: 'rtl', color: 'var(--app-text)', lineHeight: 1.9 }}>
                      {currentCard.arabic}
                    </p>
                    {currentCard.transliteration && (
                      <p className="text-xs mt-1 italic" style={{ color: 'var(--app-text3)', fontFamily: 'serif', letterSpacing: '0.02em' }}>
                        {currentCard.transliteration}
                      </p>
                    )}
                  </div>
                  <div className="py-4 text-center text-xs font-bold" style={{ color: 'var(--app-gold)', borderTop: '1px solid var(--app-border)' }}>
                    Tippen oder wischen zum Blättern
                  </div>
                </div>

                {/* Back face */}
                <div style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', transform: 'rotateY(180deg)', gridArea: '1/1' }}>
                  <div className="px-5 py-5 space-y-3">
                    <p className="text-center text-2xl opacity-40 mb-1" style={{ fontFamily: 'var(--font-amiri)', direction: 'rtl', color: 'var(--app-text)' }}>
                      {currentCard.arabic}
                    </p>
                    <div className="p-3 rounded-2xl" style={{ background: 'var(--app-surface2)' }}>
                      <p className="text-xs font-semibold mb-1" style={{ color: 'var(--app-text3)' }}>Deutsch</p>
                      <p className="text-lg font-bold" style={{ color: 'var(--app-text)' }}>{currentCard.german}</p>
                    </div>
                    {currentCard.urdu && (
                      <div className="p-3 rounded-2xl" style={{ background: 'var(--app-surface2)' }}>
                        <p className="text-xs font-semibold mb-1" style={{ color: 'var(--app-text3)' }}>اردو</p>
                        <p className="text-xl leading-loose text-right font-urdu" style={{ direction: 'rtl', color: 'var(--app-text)' }}>
                          {currentCard.urdu}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Nav + mark */}
          <div className="flex items-center gap-3">
            <Button variant="outline" size="icon" className="rounded-xl h-12 w-12 shrink-0"
              style={{ borderColor: 'var(--app-border)', color: 'var(--app-text2)' }}
              disabled={cardIndex === 0}
              onClick={() => { setCardIndex(i => i - 1); setRevealed(false); }}>
              <ChevronLeft size={20} />
            </Button>
            <Button className="flex-1 h-12 rounded-xl font-bold"
              style={progress[currentCard.id]?.learned
                ? { background: 'var(--app-emerald)', color: '#fff' }
                : { background: 'var(--app-text)', color: 'var(--app-bg)' }}
              onClick={() => {
                markLearned();
                if (cardIndex < sectionWords.length - 1)
                  setTimeout(() => { setCardIndex(i => i + 1); setRevealed(false); }, 300);
              }}>
              <Check size={16} className="mr-1" />
              {progress[currentCard.id]?.learned ? 'Gelernt ✓' : 'Als gelernt markieren'}
            </Button>
            <Button variant="outline" size="icon" className="rounded-xl h-12 w-12 shrink-0"
              style={{ borderColor: 'var(--app-border)', color: 'var(--app-text2)' }}
              disabled={cardIndex === sectionWords.length - 1}
              onClick={() => { setCardIndex(i => i + 1); setRevealed(false); }}>
              <ChevronRight size={20} />
            </Button>
          </div>

          {learnedCount > 0 && (
            <div className="rounded-2xl p-3 flex items-center gap-3" style={{ background: 'var(--app-emerald-dim)', border: '1px solid var(--app-emerald)' }}>
              <Trophy size={18} style={{ color: 'var(--app-emerald)', flexShrink: 0 }} />
              <div className="flex-1">
                <div className="flex justify-between items-center mb-1">
                  <p className="text-xs font-bold" style={{ color: 'var(--app-emerald)' }}>{learnedCount}/{sectionWords.length} Wörter gelernt</p>
                  <p className="text-xs font-bold" style={{ color: 'var(--app-emerald)' }}>{Math.round((learnedCount / sectionWords.length) * 100)}%</p>
                </div>
                <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(34,211,138,0.2)' }}>
                  <div className="h-full rounded-full"
                    style={{ width: `${(learnedCount / sectionWords.length) * 100}%`, background: 'var(--app-emerald)', transition: 'width 0.3s ease-out' }} />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── QUIZ MODE ── */}
      {mode === 'quiz' && (
        <div className="flex flex-col gap-4">
          {sectionWords.length < 2 ? (
            <p className="text-center py-10 text-sm" style={{ color: 'var(--app-text3)' }}>
              Mindestens 2 Wörter für Quiz benötigt.
            </p>
          ) : quizDone ? (
            <div className="flex flex-col items-center text-center gap-5 py-6 animate-in fade-in zoom-in duration-300">
              <div className="p-5 rounded-full" style={{ background: quizScore.correct === quizScore.total ? 'var(--app-emerald-dim)' : 'var(--app-gold-dim)' }}>
                <Trophy size={48} style={{ color: quizScore.correct === quizScore.total ? 'var(--app-emerald)' : 'var(--app-gold)' }} />
              </div>
              <div>
                <p className="text-3xl font-extrabold" style={{ color: 'var(--app-text)' }}>{quizScore.correct}/{quizScore.total}</p>
                <p className="text-base font-bold mt-1" style={{ color: quizScore.correct === quizScore.total ? 'var(--app-emerald)' : 'var(--app-text2)' }}>
                  {quizScore.correct === quizScore.total ? 'MashAllah! Alles richtig! 🎉' : quizScore.correct >= quizScore.total * 0.7 ? 'Sehr gut!' : 'Weiter üben!'}
                </p>
              </div>
              <div className="flex gap-3 w-full">
                <Button className="flex-1 h-12 rounded-xl" variant="outline"
                  style={{ borderColor: 'var(--app-border)', color: 'var(--app-text2)' }} onClick={() => setMode('learn')}>
                  <BookOpen className="mr-2" size={16} /> Lernen
                </Button>
                <Button className="flex-1 h-12 rounded-xl" style={{ background: 'var(--app-text)', color: 'var(--app-bg)' }} onClick={startQuiz}>
                  <RefreshCw className="mr-2" size={16} /> Nochmal
                </Button>
              </div>
            </div>
          ) : currentQuizWord ? (
            <>
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold" style={{ color: 'var(--app-text3)' }}>Frage {quizIndex + 1}/{quizWords.length}</p>
                <p className="text-xs font-bold" style={{ color: 'var(--app-emerald)' }}>✓ {quizScore.correct} richtig</p>
              </div>
              <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--app-surface2)' }}>
                <div className="h-full rounded-full"
                  style={{ width: `${(quizIndex / quizWords.length) * 100}%`, background: 'var(--app-gold)', transition: 'width 0.25s ease-out' }} />
              </div>

              {/* Question: Arabic word → pick German meaning */}
              <div className="rounded-3xl p-6 text-center" style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)', minHeight: 140 }}>
                <p className="text-sm font-semibold mb-3" style={{ color: 'var(--app-text3)' }}>
                  Was bedeutet dieses Wort?
                </p>
                <p className="leading-loose" style={{ fontFamily: 'var(--font-amiri)', fontSize: '2.8rem', direction: 'rtl', color: 'var(--app-text)' }}>
                  {currentQuizWord.arabic}
                </p>
                {currentQuizWord.transliteration && (
                  <p className="text-xs mt-1 italic" style={{ color: 'var(--app-text3)' }}>{currentQuizWord.transliteration}</p>
                )}
              </div>

              {/* Options */}
              <div className="space-y-2">
                {quizOptions.map((opt, i) => {
                  const isSelected = selected === opt;
                  const isCorrect = opt === correctAnswer;
                  let bg = 'var(--app-card)', border = 'var(--app-border)', color = 'var(--app-text)';
                  if (selected !== null) {
                    if (isCorrect) { bg = 'var(--app-emerald-dim)'; border = 'var(--app-emerald)'; color = 'var(--app-emerald)'; }
                    else if (isSelected) { bg = 'rgba(240,98,146,0.1)'; border = 'var(--app-rose)'; color = 'var(--app-rose)'; }
                  }
                  return (
                    <button key={i} onClick={() => handleAnswer(opt)} disabled={selected !== null}
                      className={`w-full rounded-2xl p-4 text-left transition-colors active:scale-[0.97] ${shakingOption === opt ? 'animate-shake' : ''}`}
                      style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', background: bg, border: `1px solid ${border}`, color }}>
                      <p className="text-sm font-semibold">{opt}</p>
                    </button>
                  );
                })}
              </div>

              {selected !== null && (
                <div className="space-y-3 animate-in fade-in duration-200">
                  <div className="rounded-2xl p-4" style={{
                    background: selected === correctAnswer ? 'var(--app-emerald-dim)' : 'rgba(240,98,146,0.1)',
                    border: `1px solid ${selected === correctAnswer ? 'var(--app-emerald)' : 'var(--app-rose)'}`,
                  }}>
                    <p className="text-sm font-bold" style={{ color: selected === correctAnswer ? 'var(--app-emerald)' : 'var(--app-rose)' }}>
                      {selected === correctAnswer ? '✓ Richtig! MashAllah!' : `✗ Die Antwort: ${correctAnswer}`}
                    </p>
                  </div>
                  <Button className="w-full h-12 rounded-xl" style={{ background: 'var(--app-text)', color: 'var(--app-bg)' }} onClick={nextQuiz}>
                    {quizIndex + 1 < quizWords.length ? 'Weiter →' : 'Ergebnis →'}
                  </Button>
                </div>
              )}
            </>
          ) : null}
        </div>
      )}

      {/* ── MANAGE MODE ── */}
      {mode === 'manage' && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-bold" style={{ color: 'var(--app-text)' }}>{words.length} Wörter gespeichert</p>
            <div className="flex gap-2">
              <button
                onClick={resetToDefaults}
                className="text-xs px-3 py-1.5 rounded-lg font-semibold active:opacity-60"
                style={{ background: 'var(--app-surface2)', border: '1px solid var(--app-border)', color: 'var(--app-text3)', touchAction: 'manipulation' }}
              >
                Zurücksetzen
              </button>
              <button
                onClick={() => setShowAddForm(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold active:opacity-70"
                style={{ background: 'var(--app-gold)', color: '#fff', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
              >
                <Plus size={14} /> Wort hinzufügen
              </button>
            </div>
          </div>

          {/* Word list grouped by section */}
          {[...new Map(words.map(w => [w.section, w.sectionLabel])).entries()].map(([sec, label]) => (
            <div key={sec}>
              <p className="text-xs font-bold mb-2 px-1" style={{ color: 'var(--app-text3)' }}>{label}</p>
              <div className="space-y-2">
                {words.filter(w => w.section === sec).map(w => (
                  <div key={w.id} className="flex items-center gap-3 p-3 rounded-xl"
                    style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)' }}>
                    <p className="text-xl font-bold shrink-0" style={{ fontFamily: 'var(--font-amiri)', direction: 'rtl', color: 'var(--app-text)', minWidth: 60, textAlign: 'right' }}>
                      {w.arabic}
                    </p>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold truncate" style={{ color: 'var(--app-text)' }}>{w.german}</p>
                      {w.transliteration && (
                        <p className="text-xs italic truncate" style={{ color: 'var(--app-text3)' }}>{w.transliteration}</p>
                      )}
                    </div>
                    <button
                      onClick={() => handleDeleteWord(w.id)}
                      className="shrink-0 w-8 h-8 rounded-lg flex items-center justify-center active:opacity-60"
                      style={{ background: 'rgba(240,98,146,0.1)', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
                    >
                      <Trash2 size={14} style={{ color: 'var(--app-rose)' }} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Add Word Sheet ── */}
      {showAddForm && (
        <div className="fixed inset-0 z-[60] flex items-end animate-in fade-in duration-150" style={{ background: 'rgba(0,0,0,0.55)' }}
          onClick={() => setShowAddForm(false)}>
          <div className="w-full rounded-t-3xl animate-in slide-in-from-bottom-4 duration-300 ease-out"
            style={{ background: 'var(--app-surface2)', border: '1px solid var(--app-border)', paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}
            onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 pt-5 pb-4">
              <h3 className="text-base font-extrabold" style={{ color: 'var(--app-text)' }}>Neues Wort</h3>
              <button onClick={() => setShowAddForm(false)} className="active:opacity-60" style={{ touchAction: 'manipulation' }}>
                <X size={20} style={{ color: 'var(--app-text3)' }} />
              </button>
            </div>

            <div className="px-6 space-y-3 pb-2">
              {/* Section picker */}
              <div className="flex gap-2">
                {[...new Map(words.map(w => [w.section, w.sectionLabel])).entries()].map(([sec, label]) => (
                  <button key={sec}
                    onClick={() => setForm(f => ({ ...f, section: sec, sectionLabel: label }))}
                    className="flex-1 py-2 rounded-xl text-xs font-bold transition active:opacity-70"
                    style={{
                      touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent',
                      background: form.section === sec ? 'var(--app-text)' : 'var(--app-card)',
                      color: form.section === sec ? 'var(--app-bg)' : 'var(--app-text2)',
                      border: `1px solid ${form.section === sec ? 'var(--app-text)' : 'var(--app-border)'}`,
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Arabic input */}
              <div>
                <p className="text-xs font-semibold mb-1" style={{ color: 'var(--app-text3)' }}>Arabisch *</p>
                <input
                  value={form.arabic}
                  onChange={e => setForm(f => ({ ...f, arabic: e.target.value }))}
                  placeholder="بِسْمِ"
                  className="w-full rounded-xl px-4 py-3 text-xl text-right font-bold outline-none"
                  style={{
                    background: 'var(--app-card)', border: '1px solid var(--app-border)',
                    color: 'var(--app-text)', direction: 'rtl', fontFamily: 'var(--font-amiri)',
                  }}
                />
              </div>

              {/* Transliteration */}
              <div>
                <p className="text-xs font-semibold mb-1" style={{ color: 'var(--app-text3)' }}>Transliteration</p>
                <input
                  value={form.transliteration}
                  onChange={e => setForm(f => ({ ...f, transliteration: e.target.value }))}
                  placeholder="bismi"
                  className="w-full rounded-xl px-4 py-3 text-sm outline-none"
                  style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)', color: 'var(--app-text)' }}
                />
              </div>

              {/* German */}
              <div>
                <p className="text-xs font-semibold mb-1" style={{ color: 'var(--app-text3)' }}>Deutsch *</p>
                <input
                  value={form.german}
                  onChange={e => setForm(f => ({ ...f, german: e.target.value }))}
                  placeholder="Im Namen"
                  className="w-full rounded-xl px-4 py-3 text-sm outline-none"
                  style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)', color: 'var(--app-text)' }}
                />
              </div>

              {/* Urdu */}
              <div>
                <p className="text-xs font-semibold mb-1" style={{ color: 'var(--app-text3)' }}>اردو</p>
                <input
                  value={form.urdu}
                  onChange={e => setForm(f => ({ ...f, urdu: e.target.value }))}
                  placeholder="نام سے"
                  className="w-full rounded-xl px-4 py-3 text-xl text-right outline-none font-urdu"
                  style={{ background: 'var(--app-card)', border: '1px solid var(--app-border)', color: 'var(--app-text)', direction: 'rtl' }}
                />
              </div>

              <button
                onClick={handleAddWord}
                disabled={!form.arabic.trim() || !form.german.trim()}
                className="w-full rounded-2xl py-3.5 text-sm font-extrabold active:opacity-70 transition-opacity"
                style={{
                  background: form.arabic.trim() && form.german.trim() ? 'var(--app-gold)' : 'var(--app-surface1)',
                  color: form.arabic.trim() && form.german.trim() ? '#fff' : 'var(--app-text3)',
                  touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent',
                }}
              >
                Wort speichern
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
