// Unicode glyphs inserted as REAL text — unlike the Lucide SVG icons, these
// export natively into Word/PDF/ODT and stay searchable/selectable.
export const SYMBOL_GROUPS: Record<string, string[]> = {
    Common: ['™', '®', '©', '℠', '°', '§', '¶', '†', '‡', '•', '·', '…', '–', '—', '★', '☆', '✓', '✔', '✗', '✘', '☑', '☐'],
    Math: ['×', '÷', '±', '∓', '≈', '≠', '≡', '≤', '≥', '∞', '√', '∑', '∏', '∫', '∂', '∆', '∇', 'π', 'µ', 'Ω', '∈', '∉', '⊂', '⊃', '∪', '∩', '∀', '∃', '∝', '∴', '′', '″', '½', '¼', '¾'],
    Arrows: ['←', '→', '↑', '↓', '↔', '↕', '⇐', '⇒', '⇔', '⇄', '↩', '↪', '⤴', '⤵', '➜', '➤', '»', '«'],
    Currency: ['$', '€', '£', '¥', '¢', '₹', '₽', '₩', '₿', '₪', '₱', '¤'],
    Greek: ['α', 'β', 'γ', 'δ', 'ε', 'θ', 'λ', 'μ', 'π', 'ρ', 'σ', 'τ', 'φ', 'χ', 'ψ', 'ω', 'Γ', 'Δ', 'Θ', 'Λ', 'Π', 'Σ', 'Φ', 'Ψ', 'Ω'],
    Emoji: ['😀', '😃', '😄', '😁', '😆', '😅', '😂', '🙂', '😉', '😊', '😍', '😎', '🤔', '😴', '👍', '👎', '👏', '🙏', '💪', '🔥', '⭐', '❤️', '💡', '📌', '📎', '✅', '❌', '⚠️', '📈', '📉', '🎯', '🚀'],
};

// --- Constants ---
export const FONT_FACES = ['Arial', 'Baskerville', 'Courier New', 'Futura', 'Garamond', 'Georgia', 'Gill Sans', 'Helvetica', 'Palatino', 'Times New Roman', 'Verdana', 'American Typewriter', 'Andale Mono', 'Apple Chancery', 'Bradley Hand', 'Brush Script MT', 'Comic Sans MS', 'Didot', 'Herculanum', 'Impact', 'Jazz LET', 'Marker Felt', 'Papyrus', 'Zapfino'];
export const FONT_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 56, 64, 72];
export const TEXT_COLORS = ['#000000', '#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#8b5cf6'];
export const HIGHLIGHT_COLORS = ['#ffffff', '#fecaca', '#fed7aa', '#fef08a', '#bbf7d0', '#bfdbfe', '#ddd6fe'];
export const TABLE_STYLES = ['plain', 'striped'];
