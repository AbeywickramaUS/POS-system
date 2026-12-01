import React from 'react';
import './textStatesSwap.css';

export default function CheckoutLabel({ processing, readyLabel }) {
  const [shownProcessing, setShownProcessing] = React.useState(processing);
  const label = React.useRef(null);

  React.useLayoutEffect(() => {
    const element = label.current;
    if (processing === shownProcessing) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShownProcessing(processing);
      return;
    }

    element.classList.add('is-exit');
    const style = getComputedStyle(element);
    const duration = style.transitionDuration.split(',')[0].trim();
    const milliseconds = parseFloat(duration) * (duration.endsWith('ms') ? 1 : 1000);
    const timer = window.setTimeout(() => {
      element.classList.remove('is-exit');
      element.classList.add('is-enter-start');
      setShownProcessing(processing);
    }, milliseconds);
    return () => {
      window.clearTimeout(timer);
      element.classList.remove('is-exit');
    };
  }, [processing, shownProcessing]);

  React.useLayoutEffect(() => {
    const element = label.current;
    if (element.classList.contains('is-enter-start')) {
      void element.offsetHeight;
      element.classList.remove('is-enter-start');
    }
  }, [shownProcessing]);

  return <span ref={label} aria-hidden="true" className="t-text-swap">
    {shownProcessing ? 'Processing...' : readyLabel}
  </span>;
}
