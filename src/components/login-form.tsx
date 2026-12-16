"use client";

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"

import Link from "next/link"
import styles from "@/styles/main.module.css"
import useAuth from "@/hooks/useAuth"
import HotmixLogo from "@/components/hotmix-logo"
import { useTranslation } from "@/lib/i18n-utils"

import { useRef, useState, useEffect } from 'react'
import { Loader2 } from "lucide-react"
import { OtpError } from "@/lib/otp-signup"

// Wait before another code can be sent, so the mail server isn't hammered
const RESEND_COOLDOWN_SECONDS = 60;
// After this many wrong codes the customer has to ask for a new one
const MAX_CODE_ATTEMPTS = 5;

function otpErrorMessage(err: unknown, t: (key: string) => string, fallback: string): string {
  const kind = err instanceof OtpError ? err.kind : undefined;
  if (kind === 'rate_limited') return t('auth_err_rate_limited');
  if (kind === 'network') return t('auth_err_network');
  if (kind === 'invalid_code') return t('auth_err_invalid_code');
  return t(fallback);
}

export function LoginForm() {
  const { t } = useTranslation();
  const userRef = useRef<HTMLInputElement>(null);
  const errRef = useRef<HTMLDivElement>(null);
  const { requestOtp, verifyOtp } = useAuth();

  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [otpId, setOtpId] = useState('');
  // Which email the current code was sent to, so going back and pressing Continue
  // with the same email doesn't send another one during the cooldown
  const [otpEmail, setOtpEmail] = useState('');
  const [errorMessage, setErrMsg] = useState('');
  const [infoMessage, setInfoMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendAvailableAt, setResendAvailableAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [wrongAttempts, setWrongAttempts] = useState(0);

  const secondsLeft = Math.max(0, Math.ceil((resendAvailableAt - now) / 1000));
  const tooManyAttempts = wrongAttempts >= MAX_CODE_ATTEMPTS;

  useEffect(() => {
    userRef.current?.focus();
  }, []);

  useEffect(() => {
    setErrMsg('');
  }, [email, otp]);

  // Tick once a second while the resend button is waiting
  useEffect(() => {
    if (resendAvailableAt <= Date.now()) return;
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= resendAvailableAt) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [resendAvailableAt]);

  const showError = (message: string) => {
    setInfoMsg('');
    setErrMsg(message);
    errRef.current?.focus();
  };

  const sendCode = async (address: string) => {
    const response = await requestOtp(address);
    if (!response.otpId) throw new Error('missing otpId');
    setOtpId(response.otpId);
    setOtpEmail(address);
    setOtp('');
    setWrongAttempts(0);
    const current = Date.now();
    setNow(current);
    setResendAvailableAt(current + RESEND_COOLDOWN_SECONDS * 1000);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isLoading || isResending) return;
    setErrMsg('');
    setInfoMsg('');

    if (step === 'email') {
      // Same email and a code was sent a moment ago: reuse it rather than sending another
      if (otpId && otpEmail === email.trim() && secondsLeft > 0) {
        setStep('otp');
        return;
      }
      // Another email during the cooldown waits too, so switching between addresses
      // can't be used to send codes back to back
      // (the countdown under the Continue button says how long)
      if (secondsLeft > 0) return;
      setIsLoading(true);
      try {
        await sendCode(email.trim());
        setStep('otp');
      } catch (err) {
        showError(otpErrorMessage(err, t, 'auth_err_send'));
      } finally {
        setIsLoading(false);
      }
      return;
    }

    if (tooManyAttempts) {
      showError(t('auth_err_too_many_codes'));
      return;
    }
    setIsLoading(true);
    try {
      await verifyOtp(otpId, otp.trim());
      // verifyOtp handles redirection
    } catch (err) {
      const isWrongCode = err instanceof OtpError && err.kind === 'invalid_code';
      const attempts = isWrongCode ? wrongAttempts + 1 : wrongAttempts;
      if (isWrongCode) setWrongAttempts(attempts);
      showError(attempts >= MAX_CODE_ATTEMPTS
        ? t('auth_err_too_many_codes')
        : otpErrorMessage(err, t, 'auth_err_invalid_code'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleResend = async () => {
    if (secondsLeft > 0 || isResending || isLoading) return;
    setIsResending(true);
    setErrMsg('');
    setInfoMsg('');
    try {
      await sendCode(otpEmail || email.trim());
      setInfoMsg(t('auth_code_resent'));
    } catch (err) {
      showError(otpErrorMessage(err, t, 'auth_err_send'));
    } finally {
      setIsResending(false);
    }
  };

  return (
    <Card className={styles.login_form}>
      <CardHeader className="space-y-1">
        <div className="flex justify-center mb-3">
          <Link
            href="/"
            className={styles.sign_in_up_logo}>
            <HotmixLogo className="h-6 sm:h-7 max-w-full text-greny w-auto" />
          </Link>
        </div>
        <CardTitle className="text-2xl">
          {step === 'email' ? t('auth_signin_title') : t('auth_enter_code_title')}
        </CardTitle>
        <CardDescription >
          {step === 'email'
            ? t('auth_choose_signin')
            : t('auth_sent_to', { email })}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit}>
          {errorMessage && (
            <div className="text-red-500 mb-4 text-center" ref={errRef} tabIndex={-1} role="alert">
              {errorMessage}
            </div>
          )}
          {infoMessage && !errorMessage && (
            <div className="text-greny mb-4 text-center" role="status">
              {infoMessage}
            </div>
          )}
          <div className="flex flex-col gap-6">
            {step === 'email' ? (
              <div className="grid gap-2">
                <Input
                  id="email"
                  type="email"
                  placeholder={t('profile_email')}
                  className={`${styles.login_form_input} h-12`}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  ref={userRef}
                  required
                  disabled={isLoading}
                />
              </div>
            ) : (
              <div className="grid gap-2">
                <Input
                  id="otp"
                  type="text"
                  placeholder={t('auth_otp_placeholder')}
                  className={`${styles.login_form_input} h-12`}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  required
                  disabled={isLoading}
                  autoFocus
                />
              </div>
            )}

            {step === 'otp' && (
              <p className="text-footnote text-label-2 text-center">
                {t('auth_code_help')}
              </p>
            )}

            <Button
              type="submit"
              className="w-full bg-greny hover:bg-greny/85 text-black h-12 text-base font-medium rounded-sm"
              disabled={isLoading || isResending || (step === 'otp' && tooManyAttempts)}>
              {isLoading
                ? <Loader2 className="h-6 w-6 animate-spin" />
                : (step === 'email' ? t('auth_continue') : t('auth_submit'))}
            </Button>

            {step === 'email' && otpEmail && email.trim() !== otpEmail && secondsLeft > 0 && (
              <p role="status" className="text-footnote text-label-2 text-center">
                {t('auth_wait_new_code', { seconds: String(secondsLeft) })}
              </p>
            )}

            {step === 'otp' && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  type="button"
                  variant="link"
                  className="text-greny hover:text-greny/80 p-0 h-auto font-normal"
                  onClick={handleResend}
                  disabled={isLoading || isResending || secondsLeft > 0}
                >
                  {isResending
                    ? <Loader2 className="h-4 w-4 animate-spin" />
                    : secondsLeft > 0
                      ? t('auth_resend_in', { seconds: String(secondsLeft) })
                      : t('auth_resend_code')}
                </Button>
                <Button
                  type="button"
                  variant="link"
                  className="text-greny hover:text-greny/80 p-0 h-auto font-normal"
                  onClick={() => { setStep('email'); setErrMsg(''); setInfoMsg(''); }}
                  disabled={isLoading || isResending}
                >
                  {t('auth_different_email')}
                </Button>
              </div>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
