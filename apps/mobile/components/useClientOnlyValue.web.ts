
import { useEffect, useState } from 'react';

export function useClientOnlyValue<S, C>(server: S, client: C): S | C {
  const [value, setValue] = useState<S | C>(server);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setValue(client);
    });

    return () => cancelAnimationFrame(frame);
  }, [client]);

  return value;
}
