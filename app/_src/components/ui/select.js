// Shared react-select look used across the site. The theme reads the site's
// CSS variables so it follows every theme (dark, light, glass) and can be
// reused by the platform as well. Kept dependency-free: consumers pass this
// to react-select's `theme` and `styles` props.

export function selectTheme(theme) {
    return {
        ...theme,
        borderRadius: 0,
        colors: {
            ...theme.colors,
            primary: 'var(--text-1)',
            primary25: 'var(--surface-2)',
            neutral0: 'var(--glass-menu)',
            neutral5: 'var(--glass-2)',
            neutral10: 'var(--glass-2)',
            neutral20: 'var(--control-border)',
            neutral30: 'var(--control-border-hover)',
            neutral60: 'var(--text-2)',
            neutral80: 'var(--text-1)',
        },
    };
}

export const selectStyles = {
    container: (base) => ({ ...base, width: '100%' }),
    control: (base) => ({ ...base, minHeight: 42, height: 42 }),
    valueContainer: (base) => ({ ...base, height: 42, paddingTop: 0, paddingBottom: 0 }),
    indicatorsContainer: (base) => ({ ...base, height: 42 }),
    menuPortal: (base) => ({ ...base, zIndex: 9999 }),
    menu: (base) => ({ ...base, zIndex: 9999 }),
};
