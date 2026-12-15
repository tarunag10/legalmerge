import { logEvent } from '../log';

export type CspViolationDetails = {
  effectiveDirective?: string;
  violatedDirective?: string;
  blockedURI?: string;
  sourceFile?: string;
  lineNumber?: number;
};

/** One line for the console. It holds no file content. */
export function describeCspViolation(details: CspViolationDetails): string {
  const directive = details.effectiveDirective || details.violatedDirective || 'unknown';
  const blocked = details.blockedURI || 'unknown';
  return `Content Security Policy blocked ${blocked} (${directive})`;
}

/**
 * Report CSP failures to the browser console only. There is no external
 * report endpoint, so a report never leaves the device.
 */
export function installCspReporter(target: EventTarget = document): () => void {
  const onViolation = (event: Event) => {
    const violation = event as SecurityPolicyViolationEvent;
    logEvent('csp:blocked', {
      directive: violation.effectiveDirective || violation.violatedDirective || 'unknown',
    });
    console.error(describeCspViolation(violation), {
      directive: violation.effectiveDirective || violation.violatedDirective,
      blocked: violation.blockedURI,
      source: violation.sourceFile,
      line: violation.lineNumber,
    });
  };

  target.addEventListener('securitypolicyviolation', onViolation);
  return () => target.removeEventListener('securitypolicyviolation', onViolation);
}
