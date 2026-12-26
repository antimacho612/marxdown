export interface TabMenuProps {
  tabId: number;
  name: string;
  x: number;
  y: number;
  onclose: (refocus?: boolean) => void;
}
