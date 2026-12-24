import React from 'react';
import styles from './ui.module.css';

export { selectTheme, selectStyles } from './select';

// Shared UI kit primitives for STS. They are intentionally presentational so
// they can be used from both server and client components. Colours come from
// the site CSS variables (with fallbacks), matching the rest of the site.

function cx(...parts) {
    return parts.filter(Boolean).join(' ');
}

export function Page({ as: Component = 'main', variant = 'default', className = '', children, ...rest }) {
    const variantClass = variant === 'narrow' ? styles.pageNarrow : variant === 'medium' ? styles.pageMedium : '';
    return (
        <Component className={cx(styles.page, variantClass, className)} {...rest}>
            {children}
        </Component>
    );
}

export function Title({ as: Component = 'h1', center = false, className = '', children, ...rest }) {
    return (
        <Component className={cx(styles.title, center && styles.titleCenter, className)} {...rest}>
            {children}
        </Component>
    );
}

export function Muted({ as: Component = 'p', center = false, className = '', children, ...rest }) {
    return (
        <Component className={cx(styles.muted, center && styles.center, className)} {...rest}>
            {children}
        </Component>
    );
}

export function ErrorText({ as: Component = 'p', center = false, className = '', children, ...rest }) {
    return (
        <Component className={cx(styles.error, center && styles.center, className)} {...rest}>
            {children}
        </Component>
    );
}

export function LoginPrompt({ href, action, children }) {
    return (
        <div className={styles.loginPrompt}>
            <p>{children}</p>
            <Button as="a" href={href}>
                {action}
            </Button>
        </div>
    );
}

export function SuccessText({ as: Component = 'p', center = false, className = '', children, ...rest }) {
    return (
        <Component className={cx(styles.success, center && styles.center, className)} {...rest}>
            {children}
        </Component>
    );
}

export function Button({
    as: Component = 'button',
    variant = 'default',
    size = 'md',
    type = 'button',
    className = '',
    children,
    ...rest
}) {
    const variantClass =
        variant === 'primary'
            ? styles.buttonPrimary
            : variant === 'danger'
              ? styles.buttonDanger
              : variant === 'ghost'
                ? styles.buttonGhost
                : variant === 'action'
                  ? styles.buttonAction
                  : variant === 'reset'
                    ? styles.buttonReset
                    : '';
    const props = Component === 'button' ? { type, ...rest } : rest;
    return (
        <Component className={cx(styles.button, size === 'sm' && styles.buttonSm, variantClass, className)} {...props}>
            {children}
        </Component>
    );
}

export function Input({ variant = 'default', type = 'text', className = '', ...rest }) {
    const variantClass = variant === 'search' ? styles.inputSearch : variant === 'compact' ? styles.inputCompact : '';
    return <input type={type} className={cx(styles.input, variantClass, className)} {...rest} />;
}

export function Textarea({ className = '', ...rest }) {
    return <textarea className={cx(styles.input, styles.textarea, className)} {...rest} />;
}

export function Card({ as: Component = 'div', className = '', children, ...rest }) {
    return (
        <Component className={cx(styles.card, className)} {...rest}>
            {children}
        </Component>
    );
}

export function Badge({ variant = 'neutral', className = '', children, ...rest }) {
    const variantClass =
        variant === 'success'
            ? styles.badgeSuccess
            : variant === 'danger'
              ? styles.badgeDanger
              : variant === 'warning'
                ? styles.badgeWarning
                : variant === 'accent'
                  ? styles.badgeAccent
                  : variant === 'owner'
                    ? styles.badgeOwner
                    : variant === 'special'
                      ? styles.badgeSpecial
                      : variant === 'contributor'
                        ? styles.badgeContributor
                        : '';
    return (
        <span className={cx(styles.badge, variantClass, className)} {...rest}>
            {children}
        </span>
    );
}

export function Tabs({
    tabs = [],
    active,
    label,
    compact = false,
    align = 'center',
    linkComponent: LinkComponent = 'a',
    className = '',
    ...rest
}) {
    return (
        <div
            className={cx(styles.tabs, align === 'start' && styles.tabsStart, compact && styles.tabsCompact, className)}
            role="tablist"
            aria-label={label}
            {...rest}
        >
            {tabs.map((tab) => {
                const isActive = active === tab.key;
                const tabClass = cx(styles.tab, compact && styles.tabCompact, isActive && styles.tabActive);
                if (tab.href) {
                    return (
                        <LinkComponent
                            key={tab.key}
                            href={tab.href}
                            role="tab"
                            aria-selected={isActive}
                            className={tabClass}
                            onClick={tab.onClick}
                        >
                            {tab.label}
                        </LinkComponent>
                    );
                }
                return (
                    <button
                        key={tab.key}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        className={tabClass}
                        onClick={tab.onClick}
                        disabled={tab.disabled}
                    >
                        {tab.label}
                    </button>
                );
            })}
        </div>
    );
}

export function TableWrap({ className = '', children, ...rest }) {
    return (
        <div className={cx(styles.tableWrap, className)} {...rest}>
            {children}
        </div>
    );
}

export function Table({ className = '', children, ...rest }) {
    return (
        <table className={cx(styles.table, className)} {...rest}>
            {children}
        </table>
    );
}

export function Th({ align = 'start', className = '', children, ...rest }) {
    return (
        <th className={cx(align === 'right' && styles.alignRight, className)} {...rest}>
            {children}
        </th>
    );
}

export function Td({ align = 'start', className = '', children, ...rest }) {
    return (
        <td className={cx(align === 'right' && styles.alignRight, className)} {...rest}>
            {children}
        </td>
    );
}

export function Pagination({
    page,
    totalPages,
    hasMore,
    previousLabel = 'Previous',
    nextLabel = 'Next',
    pageLabel = 'Page',
    onPrevious,
    onNext,
    className = '',
}) {
    const canGoNext = hasMore !== undefined ? Boolean(hasMore) : Boolean(totalPages && page < totalPages);
    const label = totalPages ? `${pageLabel} ${page} / ${totalPages}` : `${pageLabel} ${page}`;
    return (
        <div className={cx(styles.pager, className)}>
            <Button size="sm" onClick={onPrevious} disabled={page <= 1}>
                {previousLabel}
            </Button>
            <span className={styles.pageLabel}>{label}</span>
            <Button size="sm" onClick={onNext} disabled={!canGoNext}>
                {nextLabel}
            </Button>
        </div>
    );
}
