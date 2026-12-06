import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc
} from 'firebase/firestore';
import {
  ref,
  uploadBytes,
  getBytes
} from 'firebase/storage';

let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-llh-rules',
    firestore: {
      rules: await readFile(new URL('../firestore.rules', import.meta.url), 'utf8')
    },
    storage: {
      rules: await readFile(new URL('../storage.rules', import.meta.url), 'utf8')
    }
  });
});

after(async () => {
  await env?.cleanup();
});

test('public catalogue is readable but not writable by guests', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'products', 'jacket-1'), { title: 'Classic Biker', status: 'active' });
  });
  const guest = env.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(guest, 'products', 'jacket-1')));
  await assertFails(setDoc(doc(guest, 'products', 'jacket-2'), { title: 'Injected item' }));
});

test('only the owner identity can change store settings without a staff claim', async () => {
  const guest = env.unauthenticatedContext().firestore();
  const owner = env.authenticatedContext('owner-1', { email: 'owner@legacyleatherhouse.pk' }).firestore();
  await assertFails(setDoc(doc(guest, 'store_settings', 'main'), { whatsapp: '000' }));
  await assertSucceeds(setDoc(doc(owner, 'store_settings', 'main'), { whatsapp: '+923155573792' }));
});

test('customers cannot read another customer order or escalate their role', async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'orders', 'order-1'), {
      customerUid: 'customer-1',
      status: 'placed',
      payment: { status: 'pending' },
      totals: { totalPkr: 1000 },
      items: [{ productId: 'jacket-1' }]
    });
    await setDoc(doc(context.firestore(), 'users', 'customer-1'), {
      email: 'one@example.test',
      role: 'customer',
      status: 'active'
    });
  });

  const owner = env.authenticatedContext('customer-1', { email: 'one@example.test' }).firestore();
  const other = env.authenticatedContext('customer-2', { email: 'two@example.test' }).firestore();
  await assertSucceeds(getDoc(doc(owner, 'orders', 'order-1')));
  await assertFails(getDoc(doc(other, 'orders', 'order-1')));
  await assertFails(setDoc(doc(owner, 'users', 'customer-1'), {
    email: 'one@example.test',
    role: 'super_admin',
    status: 'active'
  }));
});

test('guest order creation is constrained and order lists remain private', async () => {
  const guest = env.unauthenticatedContext().firestore();
  await assertSucceeds(setDoc(doc(guest, 'orders', 'guest-order'), {
    status: 'placed',
    payment: { status: 'pending' },
    totals: { totalPkr: 1200 },
    items: [{ productId: 'jacket-1' }]
  }));
  await assertFails(getDocs(collection(guest, 'orders')));
});

test('tracking and checkout documents cannot be enumerated', async () => {
  const guest = env.unauthenticatedContext().firestore();
  await assertFails(getDocs(collection(guest, 'order_tracking')));
  await assertFails(getDocs(collection(guest, 'checkout_sessions')));
});

test('catalogue images are public, but bespoke uploads stay private to their owner', async () => {
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  await env.withSecurityRulesDisabled(async (context) => {
    await uploadBytes(ref(context.storage(), 'product_images/public.jpg'), bytes, { contentType: 'image/jpeg' });
  });

  const guest = env.unauthenticatedContext().storage();
  await assertSucceeds(getBytes(ref(guest, 'product_images/public.jpg')));

  const customer = env.authenticatedContext('customer-1').storage();
  const other = env.authenticatedContext('customer-2').storage();
  await assertSucceeds(uploadBytes(ref(customer, 'bespoke_uploads/customer-1/design.jpg'), bytes, { contentType: 'image/jpeg' }));
  await assertSucceeds(getBytes(ref(customer, 'bespoke_uploads/customer-1/design.jpg')));
  await assertFails(getBytes(ref(other, 'bespoke_uploads/customer-1/design.jpg')));
  await assertFails(uploadBytes(ref(guest, 'bespoke_uploads/guest/design.jpg'), bytes, { contentType: 'image/jpeg' }));
});
