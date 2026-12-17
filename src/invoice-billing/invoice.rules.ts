import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';

export function dateOnly(day: string) {
  const d = new Date(day + 'T00:00:00.000Z');
  if (!Number.isFinite(d.getTime()) || isoDay(d) !== day)
    throw new BadRequestException('Enter a valid calendar date.');
  return d;
}
export function isoDay(date: Date) {
  return date.toISOString().slice(0, 10);
}
export function todayIndia(now = new Date()) {
  return isoDay(new Date(now.getTime() + 19800000));
}
export function financialYear(date: Date) {
  return date.getUTCFullYear() - (date.getUTCMonth() < 3 ? 1 : 0);
}
export function calculate(value: string) {
  if (!/^\d{1,16}(\.\d{1,2})?$/.test(value))
    throw new BadRequestException(
      'Enter the taxable amount with up to two decimal places.',
    );
  const taxableAmount = new Prisma.Decimal(value);
  const percent = (n: number) =>
    taxableAmount
      .mul(n)
      .div(100)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const gstAmount = percent(18),
    tdsAmount = percent(2);
  const totalAmount = taxableAmount.plus(gstAmount);
  if (
    !taxableAmount.isPositive() ||
    taxableAmount.isZero() ||
    totalAmount.gte('10000000000000000')
  )
    throw new BadRequestException(
      'Taxable amount must be positive and the total must fit the invoice amount field.',
    );
  return {
    taxableAmount,
    gstAmount,
    tdsAmount,
    totalAmount,
    netReceivable: totalAmount.minus(tdsAmount),
  };
}
export function clean(value?: string | null) {
  if (value?.includes('\u0000')) throw new BadRequestException('Invalid text.');
  return value?.trim() || null;
}
export function required(value: string, label: string) {
  const result = clean(value);
  if (!result) throw new BadRequestException(label + ' is required.');
  return result;
}
export function validateReceived(
  date: Date,
  invoice: Date,
  today = todayIndia(),
) {
  if (date < invoice || isoDay(date) > today)
    throw new BadRequestException(
      'Received date must be between the invoice date and today.',
    );
}
export type Action = 'edit' | 'cancel' | 'receive' | 'correct';
export function allow(
  action: Action,
  role: UserRole,
  cancelled: boolean,
  paid: boolean,
) {
  if (cancelled) throw new ConflictException('Cancelled invoices are locked.');
  if (paid && (action === 'receive' || action === 'cancel'))
    throw new ConflictException('Invoice already received.');
  if (action === 'correct' && !paid)
    throw new ConflictException('No payment to correct.');
  if (paid && role !== UserRole.SUPER_ADMIN)
    throw new ForbiddenException(
      'Only Super Admin can correct received invoices.',
    );
}
