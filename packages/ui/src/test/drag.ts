import { act } from "@testing-library/react";

type DragType = "dragstart" | "dragover" | "drop" | "dragend";

/**
 * 1 つの DataTransfer を共有して、ドラッグのイベントを送る。
 * fireEvent は DataTransfer をイベントごとに作り直し、dragstart で入れた型が後のイベントに届かないので使わない。
 */
export function fireDrag(type: DragType, target: Element, dataTransfer: DataTransfer) {
  act(() => {
    target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
  });
}

/** 木の中のドラッグ＆ドロップの一連のイベントを送る。 */
export function dragAndDrop(source: Element, target: Element) {
  const transfer = new DataTransfer();
  fireDrag("dragstart", source, transfer);
  fireDrag("dragover", target, transfer);
  fireDrag("drop", target, transfer);
  fireDrag("dragend", source, transfer);
}
