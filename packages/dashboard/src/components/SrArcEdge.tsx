import { BaseEdge, type EdgeProps } from "@xyflow/react";

interface ArcData {
  originX?: number;
  originY?: number;
  color?: string;
  lane?: number;
  lanes?: number;
}

/** A curve that bows outward from the dendrogram center, so a ring stays attached to its parent. */
export function SrArcEdge({ id, sourceX, sourceY, targetX, targetY, style, data, markerEnd }: EdgeProps) {
  const arc = (data ?? {}) as ArcData;
  const originX = arc.originX ?? 0;
  const originY = arc.originY ?? 0;
  const midX = (sourceX + targetX) / 2;
  const midY = (sourceY + targetY) / 2;
  const outX = midX - originX;
  const outY = midY - originY;
  const len = Math.hypot(outX, outY) || 1;
  const span = Math.hypot(targetX - sourceX, targetY - sourceY);
  const bulge = Math.min(160, Math.max(36, span * 0.28));
  const lane = (arc.lane ?? 0) - ((arc.lanes ?? 1) - 1) / 2;
  const sideX = -outY / len;
  const sideY = outX / len;
  const cx = midX + (outX / len) * bulge + sideX * lane * 18;
  const cy = midY + (outY / len) * bulge + sideY * lane * 18;
  const path = `M ${sourceX} ${sourceY} Q ${cx} ${cy} ${targetX} ${targetY}`;
  return <BaseEdge id={id} path={path} markerEnd={markerEnd} style={{ ...style, stroke: arc.color ?? style?.stroke, fill: "none" }} />;
}

/** A band that leaves one column and arrives at the next. Endpoints stay on the node handles; only the curve lanes fan out. */
export function SrBandEdge({ id, sourceX, sourceY, targetX, targetY, style, data, markerEnd }: EdgeProps) {
  const band = (data ?? {}) as ArcData;
  const lane = (band.lane ?? 0) - ((band.lanes ?? 1) - 1) / 2;
  const dx = Math.max(90, Math.abs(targetX - sourceX) * 0.5);
  const fan = lane * 22;
  const path = `M ${sourceX} ${sourceY} C ${sourceX + dx} ${sourceY + fan}, ${targetX - dx} ${targetY + fan * 0.6}, ${targetX} ${targetY}`;
  return <BaseEdge id={id} path={path} markerEnd={markerEnd} style={{ ...style, stroke: band.color ?? style?.stroke, fill: "none" }} />;
}
