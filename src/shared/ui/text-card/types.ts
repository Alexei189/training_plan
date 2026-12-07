import type { CSSProperties } from "react";

export interface TextCardProps {
  header?: string;
  text?: string;
  backgroundColor?: CSSProperties["backgroundColor"];
}
