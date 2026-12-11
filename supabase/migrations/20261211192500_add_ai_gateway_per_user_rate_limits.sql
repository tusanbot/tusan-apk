CREATE TABLE public.ai_gateway_rate_limits (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action text NOT NULL,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  request_count integer NOT NULL DEFAULT 1 CHECK (request_count BETWEEN 1 AND 100),
  CONSTRAINT ai_gateway_rate_limits_pkey PRIMARY KEY (user_id, action),
  CONSTRAINT ai_gateway_rate_limits_action_length CHECK (char_length(action) BETWEEN 1 AND 64)
);

ALTER TABLE public.ai_gateway_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ai_gateway_rate_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.ai_gateway_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.consume_ai_gateway_rate_limit(
  p_user_id uuid,
  p_action text,
  p_limit integer DEFAULT 20
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_count integer;
BEGIN
  IF p_user_id IS NULL
     OR p_action IS NULL
     OR char_length(p_action) NOT BETWEEN 1 AND 64
     OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Invalid rate limit arguments';
  END IF;

  INSERT INTO public.ai_gateway_rate_limits AS current_limit
    (user_id, action, window_started_at, request_count)
  VALUES (p_user_id, p_action, now(), 1)
  ON CONFLICT (user_id, action) DO UPDATE
    SET window_started_at = CASE
          WHEN current_limit.window_started_at <= now() - interval '1 minute'
            THEN now()
          ELSE current_limit.window_started_at
        END,
        request_count = CASE
          WHEN current_limit.window_started_at <= now() - interval '1 minute'
            THEN 1
          ELSE current_limit.request_count + 1
        END
    WHERE current_limit.window_started_at <= now() - interval '1 minute'
       OR current_limit.request_count < p_limit
  RETURNING request_count INTO v_count;

  RETURN v_count IS NOT NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.consume_ai_gateway_rate_limit(uuid, text, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_ai_gateway_rate_limit(uuid, text, integer)
  TO service_role;
