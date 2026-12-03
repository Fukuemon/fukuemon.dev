# ADR-0003: mermaid の図を、ビルドでも島でも Pele で SVG にする

`mermaid` のフェンスはビルドのときに Pele で SVG にし、島で描く図も Pele で描く。  
`pele` のバージョンは範囲で書かずに 1 つに固定し、図の書体は、Pele が箱の幅を測る Arial と同じ字幅の総称にする。  
build に chromium が要らず、色を CSS 変数で渡せ、図の見た目がビルドと島で同じになり、Pele の更新でも変わらないためである。
