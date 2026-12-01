import './numberPopIn.css';

export default function CheckoutAmount({ amount }) {
  const digits = amount.toFixed(2);
  return (
    <span>
      <span className="checkout-amount-readable">Rs. {digits}</span>
      <span aria-hidden="true">
        Rs. <span key={digits} className="t-digit-group is-animating">
          {Array.from(digits, (digit, index) => (
            <span key={index} className="t-digit"
              data-stagger={index >= digits.length - 2 ? index - digits.length + 3 : undefined}>
              {digit}
            </span>
          ))}
        </span>
      </span>
    </span>
  );
}
