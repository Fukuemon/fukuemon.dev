/**
 * unkernel のイメージを引く教材の ID。サンプルは `sample` の ID、記事の教材は埋め込みの ID の `/` を `.` に替えた値である。
 * 配信のパスの 1 区間に `/` を入れられないためである。
 *
 * @param id サンプルの ID か、埋め込みの ID（`<contentId>/<埋め込みの名前>`）
 */
export const materialIdOf = (id: string) => id.replace("/", ".");
