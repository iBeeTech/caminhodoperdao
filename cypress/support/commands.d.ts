/// <reference types="cypress" />

// Tipos dos comandos customizados registrados em cypress/support/e2e.ts.
declare global {
  namespace Cypress {
    interface Chainable {
      login(email: string, password: string): Chainable<void>;
      fillForm(formData: Record<string, string>): Chainable<void>;
    }
  }
}

export {};
