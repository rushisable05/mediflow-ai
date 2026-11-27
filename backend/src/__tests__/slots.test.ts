import { describe, it, expect } from 'vitest';
import { generateTimeSlots, minutesToTime, timeToMinutes } from '../modules/appointments/slots.service';

describe('Slot Engine Utilities', () => {
  it('converts HH:mm to minutes and back accurately', () => {
    expect(timeToMinutes('09:30')).toBe(570);
    expect(minutesToTime(570)).toBe('09:30');
    expect(minutesToTime(0)).toBe('00:00');
  });

  it('generates slots excluding lunch break window', () => {
    const slots = generateTimeSlots({
      startTime: '12:00',
      endTime: '14:30',
      slotDurationMinutes: 30,
      breakStartTime: '13:00',
      breakEndTime: '14:00',
    });

    expect(slots).toEqual([
      { startTime: '12:00', endTime: '12:30' },
      { startTime: '12:30', endTime: '13:00' },
      { startTime: '14:00', endTime: '14:30' },
    ]);
  });

  it('respects buffer minutes between slots', () => {
    const slots = generateTimeSlots({
      startTime: '09:00',
      endTime: '10:00',
      slotDurationMinutes: 20,
      bufferMinutes: 10,
    });

    expect(slots).toEqual([
      { startTime: '09:00', endTime: '09:20' },
      { startTime: '09:30', endTime: '09:50' },
    ]);
  });
});
