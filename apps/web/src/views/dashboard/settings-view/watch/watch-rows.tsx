import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { ChevronRight } from 'lucide-react';
import { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { SettingsRow } from '../settings-section';

/** Leads to a page of the menu, or out of it */
export function LinkRow({
  to,
  icon,
  title,
  description,
}: {
  to: string;
  icon: ReactNode;
  title: string;
  description?: string;
}) {
  return (
    <Link
      to={to}
      className="block outline-none hover:bg-accent/50 focus-visible:bg-accent"
    >
      <SettingsRow leading={icon} title={title} description={description}>
        <ChevronRight className="size-4 text-muted-foreground" />
      </SettingsRow>
    </Link>
  );
}

export function SwitchRow({
  id,
  title,
  description,
  checked,
  onChange,
}: {
  id: string;
  title: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <SettingsRow
      title={<Label htmlFor={id}>{title}</Label>}
      description={description}
    >
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </SettingsRow>
  );
}

export function LimitRow({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <SettingsRow
      title={
        <Label htmlFor={id} className="font-normal">
          {title}
        </Label>
      }
    >
      {children}
    </SettingsRow>
  );
}

export function ChoiceRow<T extends string | number | null>({
  id,
  title,
  description,
  value,
  choices,
  label,
  placeholder,
  onChange,
}: {
  id: string;
  title: string;
  description?: string;
  value: T;
  choices: T[];
  label: (choice: T) => string;
  /** While the value is none of the choices */
  placeholder?: string;
  onChange: (choice: T) => void;
}) {
  return (
    <SettingsRow
      title={<Label htmlFor={id}>{title}</Label>}
      description={description}
    >
      <Select
        value={choices.includes(value) ? String(value) : ''}
        onValueChange={(picked) => {
          const choice = choices.find((item) => String(item) === picked);
          if (choice !== undefined) onChange(choice);
        }}
      >
        <SelectTrigger id={id} className="max-w-48 min-w-28">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {choices.map((choice) => (
            <SelectItem key={String(choice)} value={String(choice)}>
              {label(choice)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </SettingsRow>
  );
}
