// index.ts が参照で読み込み、index.ts を import する apps/playground の tsc にも型を渡す
declare module "*.ts?bundle" {
  const source: string;
  export default source;
}
