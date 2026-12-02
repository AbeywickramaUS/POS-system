import { useSyncExternalStore } from 'react';

const prefix = 'pos.sales.cart.v2.';
const selectedKey = 'pos.sales.selectedCart.v2';
const legacyKey = 'pos.sales.draft.v1';
const defaults = { cart: [], cashReceived: '', orderDiscount: 0, customerType: 'cash',
  selectedBorrowerId: '', upfrontPaid: '', checkoutId: null, pendingSale: null };

const listeners = new Set();
const busy = new Set();
function subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); }
function notify() { for (const listener of listeners) listener(); }

function makeCart(carts, values = {}) {
  const number = Math.max(0, ...carts.map(cart => cart.number)) + 1;
  return { ...defaults, ...values, id: crypto.randomUUID(), number, name: '' };
}
function save(cart) { localStorage.setItem(prefix + cart.id, JSON.stringify(cart)); }

function loadCarts() {
  const carts = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key.startsWith(prefix)) continue;
    const cart = JSON.parse(localStorage.getItem(key));
    if (cart && Array.isArray(cart.cart)) carts.push(cart);
  }
  if (!carts.length) {
    let legacy;
    try { legacy = JSON.parse(localStorage.getItem(legacyKey)); } catch { /* Invalid older draft. */ }
    const cart = makeCart([], Array.isArray(legacy?.cart) ? legacy : {});
    save(cart);
    localStorage.removeItem(legacyKey);
    carts.push(cart);
  }
  return carts.sort((a, b) => a.number - b.number);
}
let carts = loadCarts();
let activeId = sessionStorage.getItem(selectedKey);
function select(id) {
  activeId = id;
  sessionStorage.setItem(selectedKey, id);
  notify();
}
function refresh() {
  carts = loadCarts();
  if (!carts.some(cart => cart.id === activeId)) select(carts[0].id);
  else notify();
}
window.addEventListener('storage', event => {
  if (event.key === null || event.key.startsWith(prefix)) refresh();
});

export function useCartList() {
  const list = useSyncExternalStore(subscribe, () => carts);
  const selected = useSyncExternalStore(subscribe, () => activeId);
  return {
    carts: list, activeId: list.find(cart => cart.id === selected)?.id || list[0].id, select,
    addCart() {
      const cart = makeCart(carts);
      save(cart);
      carts = [...carts, cart];
      select(cart.id);
    }
  };
}

export function useCartDraft(id) {
  const draft = useSyncExternalStore(subscribe, () => carts.find(cart => cart.id === id));
  const checkingOut = useSyncExternalStore(subscribe, () => busy.has(id));
  function updateDraft(changes) {
    const stored = localStorage.getItem(prefix + id);
    if (!stored) return;
    if (changes === null) localStorage.removeItem(prefix + id);
    else save({ ...JSON.parse(stored), ...changes });
    refresh();
  }
  const setField = field => value => {
    const stored = JSON.parse(localStorage.getItem(prefix + id));
    if (!stored || busy.has(id) || stored.checkoutId || stored.pendingSale) return;
    updateDraft({ [field]: typeof value === 'function' ? value(stored[field]) : value });
  };
  function setDraftBusy(value) {
    if (value) busy.add(id);
    else busy.delete(id);
    notify();
  }
  return { draft, checkingOut, setField, updateDraft, setDraftBusy };
}

