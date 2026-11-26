import type { Metadata } from 'next';
import { ShowroomApp } from '@/ui/ShowroomApp';

export const metadata: Metadata = { title: 'The Piazza — Solare' };

export default function ShowroomPage() {
  return <ShowroomApp />;
}
