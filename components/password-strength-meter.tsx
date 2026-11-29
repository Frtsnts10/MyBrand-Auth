"use client";

import React, { useMemo } from "react";
import { CheckCircle2, Circle } from "lucide-react";
import { evaluatePasswordStrength } from "@/lib/validations/auth";

export function PasswordStrengthMeter({ password }: { password: string }) {
  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);

  return (
    <div className="mt-2 rounded-lg border border-foreground/10 bg-foreground/[0.03] dark:bg-white/[0.03] p-3 space-y-2.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-foreground/70 font-medium">Kekuatan Kata Sandi</span>
        <span className={`font-semibold ${strength.textColorClass}`}>
          {strength.label}
        </span>
      </div>

      {/* 5-segment progress bar */}
      <div className="grid grid-cols-5 gap-1.5 h-1.5">
        {[1, 2, 3, 4, 5].map((segment) => (
          <div
            key={segment}
            className={`h-full rounded-full transition-colors duration-300 ${
              strength.score >= segment
                ? strength.colorClass
                : "bg-foreground/10 dark:bg-white/10"
            }`}
          />
        ))}
      </div>

      {/* Policy checklist */}
      <ul className="grid grid-cols-1 gap-1 pt-0.5">
        {strength.criteria.map((item) => (
          <li
            key={item.key}
            className={`flex items-center gap-1.5 text-xs transition-colors ${
              item.met ? "text-emerald-600 dark:text-emerald-400" : "text-foreground/55"
            }`}>
            {item.met ? (
              <CheckCircle2 className="size-3.5 shrink-0" />
            ) : (
              <Circle className="size-3.5 shrink-0 opacity-60" />
            )}
            <span>{item.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
