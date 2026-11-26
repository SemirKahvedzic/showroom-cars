import type { Metadata } from 'next';
import { ShowroomApp } from '@/ui/ShowroomApp';

export const metadata: Metadata = { title: 'The Villa — Solare' };

export default function VillaPage() {
  return <ShowroomApp venue="villa" />;
}
