import React from 'react';

interface StatusLabelProps {
  status: string;
}

export const StatusLabel: React.FC<StatusLabelProps> = ({ status }) => {
  const s = status.toLowerCase();

  if (s === 'paid' || s === 'in stock') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11.5px] font-semibold text-[#16A34A] whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" />
        <span>{status}</span>
      </span>
    );
  }

  if (s === 'late paid' || s === 'overdue' || s === 'out of stock' || s === 'unpaid' || s === 'late') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-1 text-[11.5px] font-semibold text-[#DC2626] whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-[#DC2626]" />
        <span>{status}</span>
      </span>
    );
  }

  if (s === 'jazzcash' || s === 'easypaisa' || s === 'bank transfer') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-2.5 py-1 text-[11.5px] font-semibold text-[#0F766E] whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-[#14B8A6]" />
        <span>{status}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[11.5px] font-semibold text-[#B45309] whitespace-nowrap">
      <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B]" />
      <span>{status}</span>
    </span>
  );
};
