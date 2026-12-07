import type {Metadata} from 'next';
import RemoteSigning from '@/components/forms/RemoteSigning';

// Public page reached from the signing email. The token in the path is a
// secret: no referrer is sent to anything this page loads, and it is never
// indexed.
export const metadata: Metadata = {
	title: 'Review and sign · El Elyon',
	referrer: 'no-referrer',
	robots: {index: false, follow: false}
};

export default async function SignPage({params}: {params: Promise<{token: string}>}) {
	const {token} = await params;
	return <RemoteSigning token={token} />;
}
