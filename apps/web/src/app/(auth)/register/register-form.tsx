"use client";

import type * as React from "react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button } from "@struxa/ui/components/button";
import { Input } from "@struxa/ui/components/input";
import { Label } from "@struxa/ui/components/label";

import AuthShell from "@/components/auth-shell";
import { authClient } from "@/lib/auth-client";
import { syncLocaleFromDB } from "@/lib/sync-locale";

const emailPattern = /\S+@\S+\.\S+/;

function FieldError({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-1 text-xs text-destructive">
      <svg className="h-3 w-3 shrink-0" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zm-.75 3.75a.75.75 0 0 1 1.5 0v3.5a.75.75 0 0 1-1.5 0v-3.5zm.75 6.5a.875.875 0 1 1 0-1.75.875.875 0 0 1 0 1.75z" />
      </svg>
      {children}
    </p>
  );
}

export default function RegisterPage() {
  const t = useTranslations("auth.register");
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [touchedEmail, setTouchedEmail] = useState(false);
  const [touchedPassword, setTouchedPassword] = useState(false);

  const normalizedEmail = email.trim();
  const emailError = !normalizedEmail
    ? t("emailRequired")
    : emailPattern.test(normalizedEmail)
      ? null
      : t("emailInvalid");
  const passwordError = password.length >= 8 ? null : t("passwordMinLength");
  const showEmailError = Boolean(emailError && (hasSubmitted || touchedEmail));
  const showPasswordError = Boolean(passwordError && (hasSubmitted || touchedPassword));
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
    const { error: signUpError } = await authClient.signUp.email({
      email: normalizedEmail,
      password,
      name: displayName.trim() || normalizedEmail,
    });
    if (signUpError) {
      setIsSubmitting(false);
      setError(signUpError.message ?? t("signUpFailed"));
      return;
    }
    const { error: signInError } = await authClient.signIn.email({
      email: normalizedEmail,
      password,
    });
    setIsSubmitting(false);
    if (signInError) {
      setError(signInError.message ?? t("signInAfterFailed"));
      return;
    }
    await syncLocaleFromDB();
    router.push("/");
  };

  return (
    <AuthShell
      title={t("title")}
      subtitle={t("subtitle")}
      footer={
        <p className="text-sm text-muted-foreground">
          {t("hasAccount")}{" "}
          <a
            className="font-semibold text-foreground transition-colors hover:text-foreground/80"
            href="/login"
          >
            {t("signIn")}
          </a>
        </p>
      }
    >
      <form className="flex flex-col gap-[18px]" onSubmit={handleSubmit}>
        <div className="flex flex-col gap-2">
          <Label htmlFor="displayName" className="text-sm font-medium text-foreground">{t("displayNameLabel")}</Label>
          <Input
            id="displayName"
            name="displayName"
            className="h-12 rounded-[10px] border-border bg-background px-4 text-[15px] text-foreground placeholder:text-muted-foreground/70 md:text-[15px]"
            onChange={(event) => setDisplayName(event.target.value)}
            placeholder={t("displayNamePlaceholder")}
            type="text"
            value={displayName}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="email" className="text-sm font-medium text-foreground">{t("emailLabel")}</Label>
          <Input
            aria-invalid={showEmailError || undefined}
            id="email"
            name="email"
            className="h-12 rounded-[10px] border-border bg-background px-4 text-[15px] text-foreground placeholder:text-muted-foreground/70 md:text-[15px]"
            onChange={(event) => setEmail(event.target.value)}
            onBlur={() => setTouchedEmail(true)}
            placeholder={t("emailPlaceholder")}
            type="email"
            value={email}
          />
          {showEmailError ? <FieldError>{emailError}</FieldError> : null}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="password" className="text-sm font-medium text-foreground">{t("passwordLabel")}</Label>
          <Input
            aria-invalid={showPasswordError || undefined}
            id="password"
            name="password"
            className="h-12 rounded-[10px] border-border bg-background px-4 text-[15px] text-foreground placeholder:text-muted-foreground/70 md:text-[15px]"
            onChange={(event) => setPassword(event.target.value)}
            onBlur={() => setTouchedPassword(true)}
            placeholder={t("passwordPlaceholder")}
            type="password"
            value={password}
          />
          {showPasswordError ? <FieldError>{passwordError}</FieldError> : null}
        </div>
        <Button className="h-12 w-full rounded-[10px] bg-primary text-[15px] font-bold text-primary-foreground hover:bg-primary/90" type="submit" disabled={isDisabled}>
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
