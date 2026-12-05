import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { PublicProduct } from '../lib/types';

export interface CartLine {
  key: string;
  productId: string;
  variantId: string | null;
  slug: string;
  title: string;
  sku: string;
  pricePkr: number;
  image: string | null;
  size: string | null;
  colour: string | null;
  quantity: number;
}

interface CartValue {
  lines: CartLine[];
  count: number;
  subtotalPkr: number;
  isOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
  add: (product: PublicProduct, options?: { variantId?: string; size?: string; colour?: string; quantity?: number }) => void;
  setQuantity: (key: string, quantity: number) => void;
  remove: (key: string) => void;
  clear: () => void;
}

const STORAGE_KEY = 'llh.cart.v1';
const CartContext = createContext<CartValue | null>(null);

function loadCart(): CartLine[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CartLine[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (line) =>
        typeof line?.productId === 'string' &&
        typeof line?.key === 'string' &&
        typeof line?.quantity === 'number' &&
        typeof line?.pricePkr === 'number'
    );
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>(loadCart);
  const [isOpen, setIsOpen] = useState(false);

  const openCart = useCallback(() => setIsOpen(true), []);
  const closeCart = useCallback(() => setIsOpen(false), []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
    } catch {
      // storage may be unavailable in private modes
    }
  }, [lines]);

  const add = useCallback<CartValue['add']>((product, options) => {
    if (!product.price.isPublic || product.price.amountPkr === null) return;
    const quantity = Math.max(1, Math.min(10, options?.quantity ?? 1));
    const key = `${product.id}:${options?.variantId ?? 'default'}`;
    setLines((current) => {
      const existing = current.find((line) => line.key === key);
      if (existing) {
        return current.map((line) =>
          line.key === key ? { ...line, quantity: Math.min(10, line.quantity + quantity) } : line
        );
      }
      return [
        ...current,
        {
          key,
          productId: product.id,
          variantId: options?.variantId ?? null,
          slug: product.slug,
          title: product.title,
          sku: product.sku,
          pricePkr: product.price.amountPkr as number,
          image: product.images[0]?.url ?? null,
          size: options?.size ?? null,
          colour: options?.colour ?? product.colour ?? null,
          quantity
        }
      ];
    });
    setIsOpen(true);
  }, []);

  const setQuantity = useCallback((key: string, quantity: number) => {
    setLines((current) =>
      current
        .map((line) => (line.key === key ? { ...line, quantity: Math.max(0, Math.min(10, quantity)) } : line))
        .filter((line) => line.quantity > 0)
    );
  }, []);

  const remove = useCallback((key: string) => {
    setLines((current) => current.filter((line) => line.key !== key));
  }, []);

  const clear = useCallback(() => setLines([]), []);

  const value = useMemo<CartValue>(() => {
    const count = lines.reduce((sum, line) => sum + line.quantity, 0);
    const subtotalPkr = lines.reduce((sum, line) => sum + line.pricePkr * line.quantity, 0);
    return { lines, count, subtotalPkr, isOpen, openCart, closeCart, add, setQuantity, remove, clear };
  }, [lines, isOpen, openCart, closeCart, add, setQuantity, remove, clear]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartValue {
  const value = useContext(CartContext);
  if (!value) throw new Error('useCart must be used inside CartProvider');
  return value;
}
