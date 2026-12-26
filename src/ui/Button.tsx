import type { ComponentProps } from 'react';
import { Icon, type IconName } from './Icon';

type ButtonProps = ComponentProps<'button'> & {
  variant?: 'plain' | 'primary' | 'quiet' | 'danger';
  icon?: IconName;
};

export function Button({ variant = 'plain', icon, className = '', children, ...rest }: ButtonProps) {
  return (
    <button type="button" className={`button button-${variant} ${className}`} {...rest}>
      {icon && <Icon name={icon} size={16} />}
      {children}
    </button>
  );
}

type IconButtonProps = Omit<ComponentProps<'button'>, 'aria-label' | 'children'> & {
  icon: IconName;
  /** Accessible name, also shown as the tooltip. */
  label: string;
  /** For toggles: announces and shows the pressed state. */
  pressed?: boolean;
  /** Shown in the tooltip after the label. */
  shortcut?: string;
  filled?: boolean;
};

export function IconButton({ icon, label, pressed, shortcut, filled, className = '', ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      className={`icon-button ${className}`}
      aria-label={label}
      aria-pressed={pressed}
      data-tip={shortcut ? `${label} (${shortcut})` : label}
      {...rest}
    >
      <Icon name={icon} filled={filled} />
    </button>
  );
}
