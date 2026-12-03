# ADR-0041: IDE のファイルとシェルの同期は WebContainers の fs を正とし、WebContainers とシェルの間は HTTP の要求だけを中継する

IDE のファイルは WebContainers の fs を正とし、変わったファイルだけを両方の向きに写し、両方で変わったときは WebContainers の内容を採り、`node_modules` とドットで始まるパスは写さない。  
WebContainers とシェルの間で中継するのは HTTP の要求だけにし、vite の HMR の WebSocket は対象にしない。  
ゲストの inotify はホスト側の変更で発火しないので、ゲストで IDE のファイルを watch することも対象にしない。
