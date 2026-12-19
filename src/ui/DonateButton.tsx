import React, { useEffect, useState } from 'react';
import { DonateIcon } from '../icons';
import Modal from './Modal';

const DONATE_URL = 'https://buy.stripe.com/8x2aEWa7w0Vh0SUdte6oo01';

// A tip-jar nudge: animates open on launch (icon → "Donate" → icon), re-opens on
// hover, and opens a gentle ask before sending the user to Stripe.
const DonateButton = () => {
    const [showModal, setShowModal] = useState(false);
    const [expanded, setExpanded] = useState(false);

    useEffect(() => {
        const openT = window.setTimeout(() => setExpanded(true), 900);
        const closeT = window.setTimeout(() => setExpanded(false), 3800);
        return () => { window.clearTimeout(openT); window.clearTimeout(closeT); };
    }, []);

    const donate = () => {
        window.api.openExternal(DONATE_URL).catch(() => { /* main unavailable */ });
        setShowModal(false);
    };

    return (
        <>
            <button
                title="Support Scribe"
                aria-label="Support Scribe"
                onMouseEnter={() => setExpanded(true)}
                onMouseLeave={() => setExpanded(false)}
                onClick={() => setShowModal(true)}
                className="relative flex items-center overflow-hidden rounded-full px-2 py-2 text-pink-600 dark:text-pink-400 bg-pink-500/10 hover:bg-pink-500/15 border border-pink-400/30 backdrop-blur-sm shadow-sm transition-colors"
            >
                <DonateIcon />
                {/* grid 0fr -> 1fr animates to the label's natural width perfectly
                    smoothly (no max-width snap, no margin jump). */}
                <span className={`grid transition-[grid-template-columns] duration-500 ease-in-out ${expanded ? 'grid-cols-[1fr]' : 'grid-cols-[0fr]'}`}>
                    <span className="overflow-hidden">
                        <span className="block whitespace-nowrap pl-1.5 pr-0.5 text-sm font-medium">Donate</span>
                    </span>
                </span>
                {/* glassy shine sweep, delayed so it fires once the pill is open */}
                {expanded && (
                    <span className="pointer-events-none absolute inset-0 overflow-hidden rounded-full">
                        <span
                            className="absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/55 to-transparent"
                            style={{ animation: 'shine 850ms ease-in-out 360ms 1' }}
                        />
                    </span>
                )}
            </button>
            {showModal && (
                <Modal onClose={() => setShowModal(false)}>
                    <div className="flex items-center gap-2">
                        <span className="text-2xl">💛</span>
                        <h2 className="text-lg font-bold">Support Scribe</h2>
                    </div>
                    <p className="my-3 text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                        Free apps still cost us money and time to build. Show some appreciation and love for our
                        time with a small donation. We carry on the love by donating 10% of all company profits to
                        charities.
                    </p>
                    <div className="flex justify-end gap-2 mt-4">
                        <button onClick={() => setShowModal(false)} className="px-4 py-2 rounded bg-gray-200 dark:bg-gray-600 hover:bg-gray-300 dark:hover:bg-gray-500">Eh, nevermind</button>
                        <button onClick={donate} className="px-4 py-2 rounded bg-pink-500 text-white hover:bg-pink-600 font-medium">Donate now</button>
                    </div>
                </Modal>
            )}
        </>
    );
};

export default DonateButton;
