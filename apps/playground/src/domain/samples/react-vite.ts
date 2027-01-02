import type { PlaygroundProject } from "@fukuemon/playground-project";

import packageLock from "../locks/react-vite/package-lock.json?raw";
import { INDEX_HTML, MAIN, STYLE } from "./react-entry";

const REACT_PACKAGE = {
  name: "playground-react",
  private: true,
  type: "module",
  scripts: { dev: "vite" },
  dependencies: { react: "19.3.1", "react-dom": "19.3.1" },
  devDependencies: { vite: "8.4.1", "@vitejs/plugin-react": "6.3.1" },
};

const JSON_INDENT = 2;

const VITE_CONFIG = `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // ログの端末はほかのプロセスと共有するので、画面を消さない
  clearScreen: false,
});
`;

const CART_APP = `import { useState } from "react";

import type { Product } from "./Item.tsx";
import { ItemList } from "./ItemList.tsx";
import { Total } from "./Total.tsx";

const PRODUCTS: Product[] = [
  { id: "apple", name: "りんご", price: 120 },
  { id: "bread", name: "食パン", price: 250 },
  { id: "milk", name: "牛乳", price: 210 },
];

// 数量は App が持ち、一覧と合計の両方に渡す（状態の持ち上げ）
export function App() {
  const [quantities, setQuantities] = useState<Record<string, number>>({
    apple: 1,
    bread: 0,
    milk: 2,
  });

  function changeQuantity(id: string, quantity: number) {
    setQuantities((current) => ({ ...current, [id]: Math.max(0, quantity) }));
  }

  return (
    <main>
      <h1>買い物かご</h1>
      <ItemList products={PRODUCTS} quantities={quantities} onChange={changeQuantity} />
      <Total products={PRODUCTS} quantities={quantities} />
    </main>
  );
}
`;

const CART_ITEM_LIST = `import { Item, type Product } from "./Item.tsx";

type Props = {
  products: Product[];
  quantities: Record<string, number>;
  onChange: (id: string, quantity: number) => void;
};

export function ItemList({ products, quantities, onChange }: Props) {
  return (
    <ul>
      {products.map((product) => (
        <Item
          key={product.id}
          product={product}
          quantity={quantities[product.id]}
          onChange={(quantity) => onChange(product.id, quantity)}
        />
      ))}
    </ul>
  );
}
`;

const CART_ITEM = `export type Product = { id: string; name: string; price: number };

type Props = {
  product: Product;
  quantity: number;
  onChange: (quantity: number) => void;
};

export function Item({ product, quantity, onChange }: Props) {
  return (
    <li>
      <span style={{ flex: 1 }}>
        {product.name}（{product.price} 円）
      </span>
      <button
        type="button"
        aria-label={product.name + "を 1 つ減らす"}
        disabled={quantity === 0}
        onClick={() => onChange(quantity - 1)}
      >
        −
      </button>
      <span aria-live="polite">{quantity}</span>
      <button
        type="button"
        aria-label={product.name + "を 1 つ増やす"}
        onClick={() => onChange(quantity + 1)}
      >
        ＋
      </button>
    </li>
  );
}
`;

const CART_TOTAL = `import type { Product } from "./Item.tsx";

type Props = { products: Product[]; quantities: Record<string, number> };

export function Total({ products, quantities }: Props) {
  const count = products.reduce((sum, product) => sum + quantities[product.id], 0);
  const price = products.reduce(
    (sum, product) => sum + product.price * quantities[product.id],
    0,
  );
  return (
    <p>
      {count} 点、合計 <strong>{price.toLocaleString("ja-JP")} 円</strong>
    </p>
  );
}
`;

/** React のコンポーネントを、Vite の開発サーバーで動かすプロジェクト。開いた直後に、5173 番の開発サーバーを動かす。 */
export const reactViteProject = {
  tool: "node",
  version: "sample-1",
  files: {
    "package.json": JSON.stringify(REACT_PACKAGE, null, JSON_INDENT) + "\n",
    "package-lock.json": packageLock,
    "vite.config.ts": VITE_CONFIG,
    "index.html": INDEX_HTML,
    "src/main.tsx": MAIN,
    "src/App.tsx": CART_APP,
    "src/ItemList.tsx": CART_ITEM_LIST,
    "src/Item.tsx": CART_ITEM,
    "src/Total.tsx": CART_TOTAL,
    "src/style.css": STYLE,
  },
  open: "src/App.tsx",
  start: [{ command: "npm", args: ["run", "dev"], name: "開発サーバー" }],
} satisfies PlaygroundProject;
