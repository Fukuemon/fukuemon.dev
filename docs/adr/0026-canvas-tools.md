# ADR-0026: キャンバスを、構成図の draw.io の Embed Mode と、手描きの図の Excalidraw の、別のパスの 2 つのツールにする

構成図は `embed.diagrams.net` を iframe で読み込む draw.io で、手描きの図はバンドルして自分のページから配る Excalidraw で描き、どちらのパスにも isolation のヘッダを返さない。  
クラウドのアイコンは draw.io の内蔵のライブラリを使い、再配布の条件を確認できていないので Excalidraw には配らない。  
draw.io の Embed Mode が isolation のヘッダを返すパスで動かず、公式がサポートする埋め込みの形がこれだけのためである。
