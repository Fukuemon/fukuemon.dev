# ADR-0001: Node と npm の実行に WebContainers を使い、API を呼ぶコードを 1 つのモジュールに閉じる

Node と npm の実行に `@webcontainer/api` を使い、WebContainers の API を呼ぶコードを 1 つのモジュールに閉じる。  
比べた 3 つの方式のうち、Cookie を含む認可コードフローがコードを変えずに最後まで通ったのが WebContainers だけで、閉じておけば方式を差し替えるときに直す範囲が決まるためである。
