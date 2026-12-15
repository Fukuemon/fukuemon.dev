# 読者の identity を前提とする機能を作らず、バックエンドを持たない

サイトは匿名の訪問者向けにして Worker は静的アセットの配信だけを行い、アカウントと認証と Bookmark、Highlight、Annotation を作らず、訪問者の状態はブラウザの中にだけ置く。  
運営者 1 名で、サーバーの永続的な状態とその保守を持たないためである。  
例外は、シェルのペインの外への HTTP を通す Worker（[shell-pane-with-unkernel](shell-pane-with-unkernel.md)）だけで、この Worker も訪問者の状態を持たない。
