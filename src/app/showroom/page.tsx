import type { Metadata } from 'next';
import { ShowroomApp } from '@/ui/ShowroomApp';

export const metadata: Metadata = { title: 'Showroom — Aurum Car Showroom' };

export default function ShowroomPage() {
  return <ShowroomApp />;
}
