/**
 * Disclaimer — legal footer note.
 */

import React from 'react';

export default function Disclaimer(): React.ReactElement {
  return (
    <p className="text-center text-xs text-slate-500">
      ⚕️ <span className="font-medium text-slate-400">For education and research only. Not a medical device.</span>
      {' '}PulseCam does not diagnose, treat, or monitor any medical condition.
      Always consult a qualified healthcare professional for medical advice.
    </p>
  );
}
