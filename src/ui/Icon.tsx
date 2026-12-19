import React from 'react';
import { Plus, Trash, Columns, Rows } from 'lucide-react';
import {
    BoldIcon, ItalicIcon, UnderlineIcon, StrikethroughIcon, CodeIcon, LinkIcon, QuoteIcon, H1Icon, H2Icon, H3Icon,
    NumberedListIcon, BulletedListIcon, AlignLeftIcon, AlignCenterIcon, AlignRightIcon, AlignJustifyIcon,
    IndentIcon, OutdentIcon, ImageIcon, HorizontalRuleIcon, SaveIcon, OpenIcon, UndoIcon, RedoIcon,
    SuperscriptIcon, SubscriptIcon, TableIcon, TocIcon, FootnoteIcon, CitationIcon, ShapesIcon, FindIcon,
    NewIcon, SaveAsIcon, PrintIcon, ExportIcon, CloseIcon, ShareIcon, InfoIcon, ClearFormattingIcon,
    IncreaseFontSizeIcon, DecreaseFontSizeIcon, CutIcon, CopyIcon, PasteIcon, SettingsIcon, TemplateIcon,
    SymbolIcon, ContactIcon, UpdateIcon, DonateIcon
} from '../icons';

export const Icon = ({ icon }: { icon: string }) => {
    const iconMap: { [key: string]: React.ReactElement } = {
        bold: <BoldIcon />,
        italic: <ItalicIcon />,
        underline: <UnderlineIcon />,
        strikethrough: <StrikethroughIcon />,
        code: <CodeIcon />,
        link: <LinkIcon />,
        quote: <QuoteIcon />,
        h1: <H1Icon />,
        h2: <H2Icon />,
        h3: <H3Icon />,
        numbered_list: <NumberedListIcon />,
        bulleted_list: <BulletedListIcon />,
        align_left: <AlignLeftIcon />,
        align_center: <AlignCenterIcon />,
        align_right: <AlignRightIcon />,
        align_justify: <AlignJustifyIcon />,
        indent: <IndentIcon />,
        outdent: <OutdentIcon />,
        image: <ImageIcon />,
        horizontal_rule: <HorizontalRuleIcon />,
        save: <SaveIcon />,
        open: <OpenIcon />,
        undo: <UndoIcon />,
        redo: <RedoIcon />,
        superscript: <SuperscriptIcon />,
        subscript: <SubscriptIcon />,
        table: <TableIcon />,
        toc: <TocIcon />,
        footnote: <FootnoteIcon />,
        citation: <CitationIcon />,
        shapes: <ShapesIcon />,
        find: <FindIcon />,
        new: <NewIcon />,
        save_as: <SaveAsIcon />,
        print: <PrintIcon />,
        export: <ExportIcon />,
        close: <CloseIcon />,
        share: <ShareIcon />,
        info: <InfoIcon />,
        clear: <ClearFormattingIcon />,
        increase_font: <IncreaseFontSizeIcon />,
        decrease_font: <DecreaseFontSizeIcon />,
        cut: <CutIcon />,
        copy: <CopyIcon />,
        paste: <PasteIcon />,
        settings: <SettingsIcon />,
        template: <TemplateIcon />,
        symbol: <SymbolIcon />,
        contact: <ContactIcon />,
        update: <UpdateIcon />,
        donate: <DonateIcon />,
        insert_row: <Plus />,
        delete_row: <Trash />,
        insert_col: <Columns />,
        delete_col: <Rows />,
    };

    return iconMap[icon] || null;
};

// Helper to safely render an icon value which may be a React component (function) or a React element
export const renderIconValue = (iconValue: any) => {
    if (!iconValue) return null;
    try {
        if (typeof iconValue === 'function') {
            return React.createElement(iconValue);
        }
        return iconValue;
    } catch (err) {
        return null;
    }
};
