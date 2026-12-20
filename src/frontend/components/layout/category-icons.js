import {
  Monitor,
  Cpu,
  Keyboard,
  Mouse,
  Laptop,
  Armchair,
  CircuitBoard,
  Headphones,
  HardDrive,
  Fan,
  Box,
  Zap,
  MemoryStick,
  Gamepad2,
} from "lucide-react";
export function categoryIcon(slug) {
  if (/ban-phim|keyboard/.test(slug)) return Keyboard;
  if (/chuot|mouse/.test(slug)) return Mouse;
  if (/laptop/.test(slug)) return Laptop;
  if (/ghe|chair/.test(slug)) return Armchair;
  if (/cpu|processor/.test(slug)) return Cpu;
  if (/ram/.test(slug)) return MemoryStick;
  if (/mainboard|vga/.test(slug)) return CircuitBoard;
  if (/tai-nghe/.test(slug)) return Headphones;
  if (/o-cung/.test(slug)) return HardDrive;
  if (/tan-nhiet/.test(slug)) return Fan;
  if (/vo-case/.test(slug)) return Box;
  if (/nguon/.test(slug)) return Zap;
  if (/gaming/.test(slug)) return Gamepad2;
  return Monitor;
}
