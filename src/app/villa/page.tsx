import type { Metadata } from 'next';
import { ShowroomApp } from '@/ui/ShowroomApp';

export const metadata: Metadata = { title: 'Villa — Villa Showroom on the Cliff' };

export default function VillaPage() {
  return <ShowroomApp venue="villa" />;
}
