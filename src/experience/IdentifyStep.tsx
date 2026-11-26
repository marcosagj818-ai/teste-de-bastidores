import { useState, type FormEvent } from 'react';
import { LIMITS, ROLES, VOLUMES } from '../content/questions';
import { validateIdentity } from '../lib/validation';
import type { Identity } from '../lib/types';
import { Choices, Field } from './fields';

const asOptions = (list: readonly string[]) => list.map((v) => ({ value: v, label: v }));

export function IdentifyStep({
  identity, onChange, onNext,
}: { identity: Identity; onChange: (patch: Partial<Identity>) => void; onNext: () => void }) {
  const [tried, setTried] = useState(false);
  const errors = tried ? validateIdentity(identity) : {};

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = validateIdentity(identity);
    setTried(true);
    const first = Object.keys(found)[0];
    if (first) {
      (event.currentTarget.querySelector(`[name="${first}"]`) as HTMLElement | null)?.focus();
      return;
    }
    onNext();
  }

  return (
    <form id="step-form" className="step" onSubmit={submit} noValidate>
      <h1 className="step__title" tabIndex={-1} data-heading>
        Antes de começar, de qual lava-jato vamos falar?
      </h1>
      <p className="step__hint">Usamos isso só para saber de quem são as respostas.</p>

      <div className="grid-2">
        <Field
          id="businessName" name="businessName" label="Nome do lava-jato" autoComplete="organization"
          maxLength={LIMITS.name} value={identity.businessName} error={errors.businessName} data-autofocus
          onChange={(e) => onChange({ businessName: e.target.value })}
        />
        <Field
          id="responsibleName" name="responsibleName" label="Seu nome" autoComplete="name"
          maxLength={LIMITS.name} value={identity.responsibleName} error={errors.responsibleName}
          onChange={(e) => onChange({ responsibleName: e.target.value })}
        />
        <Field
          id="city" name="city" label="Cidade ou bairro" optional autoComplete="address-level2"
          maxLength={LIMITS.city} value={identity.city}
          onChange={(e) => onChange({ city: e.target.value })}
        />
        <Field
          id="contact" name="contact" label="WhatsApp para retorno" optional type="tel" inputMode="tel" autoComplete="tel"
          maxLength={LIMITS.contact} value={identity.contact} error={errors.contact}
          onChange={(e) => onChange({ contact: e.target.value })}
        />
      </div>

      <Choices name="role" legend="Sua função" options={asOptions(ROLES)} value={identity.role} onChange={(role) => onChange({ role })} />
      <Choices
        name="dailyVolume" legend="Veículos atendidos num dia comum" options={asOptions(VOLUMES)}
        value={identity.dailyVolume} onChange={(dailyVolume) => onChange({ dailyVolume })}
      />
    </form>
  );
}
