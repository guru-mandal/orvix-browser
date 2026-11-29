import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Lock, ShieldCheck, Delete, X } from 'lucide-react';

interface PinLockModalProps {
  mode: 'verify' | 'setup';
  title: string;
  subtitle: string;
  expectedPin?: string;
  onSuccess: (pin: string) => void;
  onCancel: () => void;
}

const KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];

export const PinLockModal: React.FC<PinLockModalProps> = ({
  mode,
  title,
  subtitle,
  expectedPin = '',
  onSuccess,
  onCancel,
}) => {
  const [step, setStep] = useState<'enter' | 'confirm'>('enter');
  const [firstPin, setFirstPin] = useState('');
  const [digits, setDigits] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleDigit = (d: string) => {
    setErrorMsg(null);
    if (d === 'del') {
      setDigits((prev) => prev.slice(0, -1));
      return;
    }
    if (digits.length >= 4) return;
    const next = digits + d;
    setDigits(next);

    if (next.length === 4) {
      window.setTimeout(() => {
        if (mode === 'verify') {
          if (next === expectedPin) {
            onSuccess(next);
          } else {
            setErrorMsg('Incorrect 4-digit PIN. Try again.');
            setDigits('');
          }
        } else {
          if (step === 'enter') {
            setFirstPin(next);
            setDigits('');
            setStep('confirm');
          } else {
            if (next === firstPin) {
              onSuccess(next);
            } else {
              setErrorMsg('PINs did not match. Enter a 4-digit PIN again.');
              setFirstPin('');
              setDigits('');
              setStep('enter');
            }
          }
        }
      }, 120);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        handleDigit('del');
      } else if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [digits, step, firstPin, mode, expectedPin]);

  const activeTitle =
    mode === 'setup' && step === 'confirm' ? 'Confirm 4-Digit PIN' : title;
  const activeSubtitle =
    mode === 'setup' && step === 'confirm'
      ? 'Re-enter your 4-digit PIN to activate lock.'
      : subtitle;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onCancel}
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 12 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        role="dialog"
        aria-label={activeTitle}
        className="relative z-10 w-full max-w-xs rounded-3xl bg-white dark:bg-[#1e2124] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#E8EAED] shadow-2xl p-6"
      >
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel PIN entry"
          className="absolute top-3.5 right-3.5 w-8 h-8 rounded-xl flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex flex-col items-center text-center mb-5">
          <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center mb-3">
            {mode === 'setup' ? (
              <ShieldCheck className="w-5 h-5" />
            ) : (
              <Lock className="w-5 h-5" />
            )}
          </div>
          <h2 className="font-display text-base font-bold">{activeTitle}</h2>
          <p className="text-xs text-slate-500 dark:text-[#9AA0A6] mt-1 leading-relaxed">
            {activeSubtitle}
          </p>
        </div>

        {/* 4-dot PIN indicator */}
        <div
          aria-label={`${digits.length} of 4 digits entered`}
          className="flex items-center justify-center gap-3.5 mb-3"
        >
          {[0, 1, 2, 3].map((idx) => (
            <span
              key={idx}
              className={`w-3.5 h-3.5 rounded-full border transition-all duration-150 ${
                idx < digits.length
                  ? 'bg-emerald-500 border-emerald-500 scale-110'
                  : 'border-slate-300 dark:border-white/25 bg-transparent'
              }`}
            />
          ))}
        </div>

        <div className="h-5 mb-2 flex items-center justify-center">
          {errorMsg && (
            <p className="text-[11.5px] font-medium text-rose-500 text-center">
              {errorMsg}
            </p>
          )}
        </div>

        {/* Numeric Keypad */}
        <div className="grid grid-cols-3 gap-2.5">
          {KEYPAD.map((key, idx) => {
            if (key === '') {
              return <div key={idx} aria-hidden="true" />;
            }
            if (key === 'del') {
              return (
                <button
                  key="del"
                  type="button"
                  onClick={() => handleDigit('del')}
                  aria-label="Delete last digit"
                  className="h-12 rounded-2xl flex items-center justify-center text-slate-500 dark:text-[#BDC1C6] hover:bg-slate-100 dark:hover:bg-white/10 active:scale-95 transition-all"
                >
                  <Delete className="w-5 h-5" />
                </button>
              );
            }
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleDigit(key)}
                className="h-12 rounded-2xl bg-slate-100 dark:bg-[#2b2f33] hover:bg-slate-200 dark:hover:bg-[#353a3f] font-mono text-lg font-semibold active:scale-95 transition-all"
              >
                {key}
              </button>
            );
          })}
        </div>
      </motion.div>
    </div>
  );
};
