'use client';

import { PERMISSIONS, type PermissionKey, type PermissionSet } from '@/lib/crm-access';

/** Caixas das permissões de uma pessoa. */
export function PermissionFields({
  value,
  onChange,
  disabled,
}: {
  value: PermissionSet;
  onChange: (key: PermissionKey, on: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-2">
      {PERMISSIONS.map((p) => (
        <label key={p.key} className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-primary"
            checked={value[p.key]}
            disabled={disabled}
            onChange={(e) => onChange(p.key, e.target.checked)}
          />
          <span>
            {p.label}
            <span className="block text-xs text-muted-foreground">{p.hint}</span>
          </span>
        </label>
      ))}
    </div>
  );
}
