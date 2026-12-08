"use client";

import type * as React from "react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button } from "@struxa/ui/components/button";
import { Input } from "@struxa/ui/components/input";
import { Label } from "@struxa/ui/components/label";

import AuthShell from "@/components/auth-shell";
import { useAuthSettings } from "@/components/auth-settings-context";
import { authClient } from "@/lib/auth-client";
import { syncLocaleFromDB } from "@/lib/sync-locale";

const emailPattern = /\S+@\S+\.\S+/;

function FieldError({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-1.5 text-xs text-danger-foreground">
      <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zm-.75 3.75a.75.75 0 0 1 1.5 0v3.5a.75.75 0 0 1-1.5 0v-3.5zm.75 6.5a.875.875 0 1 1 0-1.75.875.875 0 0 1 0 1.75z" />
      </svg>
      {children}
    </p>
  );
}

export default function LoginPage() {
  const t = useTranslations("auth.login");
  const router = useRouter();
  const { smtpEnabled } = useAuthSettings();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hasSubmitted, setHasSubmitted] = useState(false);

  const normalizedEmail = email.trim();
  const emailError = !normalizedEmail
    ? t("emailRequired")
    : emailPattern.test(normalizedEmail)
      ? null
      : t("emailInvalid");
  const passwordError = password.length >= 8 ? null : t("passwordMinLength");
  const showEmailError = Boolean(emailError && hasSubmitted);
  const showPasswordError = Boolean(passwordError && hasSubmitted);
  const isDisabled = Boolean(emailError || passwordError || isSubmitting);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setHasSubmitted(true);
    setError(null);
    if (emailError || passwordError) {
      setError(t("fixHighlighted"));
      return;
    }
    setIsSubmitting(true);
    const { error: signInError } = await authClient.signIn.email({
      email: normalizedEmail,
      password,
    });
    setIsSubmitting(false);
    if (signInError) {
      setError(signInError.message ?? t("signInFailed"));
      return;
    }
    await syncLocaleFromDB();
    const params = new URLSearchParams(window.location.search);
    const next = params.get("next");
    const target = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
    window.location.assign(target);
  };

  return (
    <AuthShell
      title={t("title")}
      subtitle={t("subtitle")}
      footer={
        <p className="text-sm text-muted-foreground">
          {t("noAccount")}{" "}
          <a
            className="font-semibold text-foreground transition-colors hover:text-foreground/80"
            href="/register"
          >
            {t("register")}
          </a>
        </p>
      }
    >
      <form className="flex flex-col gap-[18px]" onSubmit={handleSubmit}>
        <div className="flex flex-col gap-2">
          <Label htmlFor="email" className="text-sm font-medium text-foreground">
            {t("emailLabel")}
          </Label>
          <Input
            aria-invalid={showEmailError || undefined}
            id="email"
            name="email"
            className="h-12 rounded-[10px] border-border bg-background px-4 text-[15px] text-foreground placeholder:text-muted-foreground/70 md:text-[15px]"
            onChange={(event) => setEmail(event.target.value)}
            placeholder={t("emailPlaceholder")}
            type="email"
            value={email}
          />
          {showEmailError ? <FieldError>{emailError}</FieldError> : null}
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password" className="text-sm font-medium text-foreground">
              {t("passwordLabel")}
            </Label>
            {smtpEnabled ? (
              <a
                className="text-[13px] text-muted-foreground transition-colors hover:text-foreground"
                href="/forgot-password"
              >
                {t("forgotPassword")}
              </a>
            ) : null}
          </div>
          <Input
            aria-invalid={showPasswordError || undefined}
            id="password"
            name="password"
            className="h-12 rounded-[10px] border-border bg-background px-4 text-[15px] text-foreground placeholder:text-muted-foreground/70 md:text-[15px]"
            onChange={(event) => setPassword(event.target.value)}
            placeholder={t("passwordPlaceholder")}
            type="password"
            value={password}
          />
          {showPasswordError ? <FieldError>{passwordError}</FieldError> : null}
        </div>
        <Button
          className="h-12 w-full rounded-[10px] bg-primary text-[15px] font-bold text-primary-foreground hover:bg-primary/90"
          type="submit"
          disabled={isDisabled}
        >
          {isSubmitting ? t("submitting") : t("submit")}
        </Button>
        {error ? (
          <div className="rounded-[10px] border border-danger-border bg-danger-bg px-3.5 py-2.5">
            <FieldError>{error}</FieldError>
          </div>
        ) : null}
      </form>
    </AuthShell>
  );
}
