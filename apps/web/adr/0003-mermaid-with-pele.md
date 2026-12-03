# ADR-0003: mermaid の図を、ビルドでも島でも Pele で SVG にする

`mermaid` のフェンスはビルドのときに Pele で SVG にし、島で描く図も Pele で描く。  
build に chromium が要らず、色を CSS 変数で渡せ、ビルドと島で図の見た目が同じになるためである。
