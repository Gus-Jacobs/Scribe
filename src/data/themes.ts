/** Built-in color themes; `custom` is driven by the user's own colors. */

export interface ThemeSpec {
    background: string;
    text: string;
    editorBackground: string;
    editorText: string;
    toolbar: string;
}

export interface CustomTheme extends ThemeSpec {
    backgroundImage: string;
}

export const themes: Record<string, ThemeSpec> = {
    light: {
        background: 'bg-gray-100',
        text: 'text-gray-800',
        editorBackground: 'bg-white',
        editorText: 'text-black',
        toolbar: 'bg-white',
    },
    dark: {
        background: 'bg-gray-900',
        text: 'text-white',
        editorBackground: 'bg-gray-800',
        editorText: 'text-white',
        toolbar: 'bg-gray-800',
    },
    // Colorful themes pair a bright backdrop with a frosted DARK toolbar so the
    // ribbon's white icons/text stay readable (the old translucent-white bars
    // had almost no contrast).
    sepia: {
        background: 'bg-amber-50',
        text: 'text-stone-800',
        editorBackground: 'bg-amber-50',
        editorText: 'text-stone-800',
        toolbar: 'bg-amber-200',
    },
    ocean: {
        background: 'bg-gradient-to-br from-sky-500 to-teal-500',
        text: 'text-white',
        editorBackground: 'bg-white',
        editorText: 'text-black',
        toolbar: 'bg-sky-950/80',
    },
    sunset: {
        background: 'bg-gradient-to-br from-orange-500 to-pink-600',
        text: 'text-white',
        editorBackground: 'bg-white',
        editorText: 'text-black',
        toolbar: 'bg-rose-950/80',
    },
    forest: {
        background: 'bg-gradient-to-br from-emerald-500 to-lime-600',
        text: 'text-white',
        editorBackground: 'bg-white',
        editorText: 'text-black',
        toolbar: 'bg-emerald-950/80',
    },
    lavender: {
        background: 'bg-gradient-to-br from-violet-500 to-indigo-600',
        text: 'text-white',
        editorBackground: 'bg-white',
        editorText: 'text-black',
        toolbar: 'bg-indigo-950/80',
    },
    custom: {
        background: '',
        text: '',
        editorBackground: '',
        editorText: '',
        toolbar: '',
    }
};

export const DEFAULT_CUSTOM_THEME: CustomTheme = {
    background: '#ffffff',
    text: '#000000',
    editorBackground: '#ffffff',
    editorText: '#000000',
    toolbar: '#f3f4f6',
    backgroundImage: '',
};
