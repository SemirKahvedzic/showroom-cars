import type { Metadata } from 'next';
import { DriveApp } from '@/ui/drive/DriveApp';

export const metadata: Metadata = { title: 'Test Drive — Villa Open-Air Showroom' };

export default function DrivePage() {
  return <DriveApp />;
}
