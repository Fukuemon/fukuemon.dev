// データはメモリに持つので、サーバーを起動し直すと初期の 3 冊に戻る
const books = [
  { id: 1, title: "React ではじめる画面づくり", author: "山田" },
  { id: 2, title: "Hono で書く小さな API", author: "佐藤" },
  { id: 3, title: "SQL の集計入門", author: "鈴木" },
];

export function listBooks(query) {
  if (!query) return books;
  return books.filter((book) => book.title.includes(query));
}

export function findBook(id) {
  return books.find((book) => book.id === id);
}

export function addBook(title, author) {
  const book = { id: Math.max(0, ...books.map((b) => b.id)) + 1, title, author };
  books.push(book);
  return book;
}
