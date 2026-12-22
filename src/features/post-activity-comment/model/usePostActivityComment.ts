import { usePostActivityCommentMutation } from "@/entities/activity-comment";

export function usePostActivityComment(activityId: string) {
  const [trigger, { isLoading }] = usePostActivityCommentMutation();

  const submit = async (body: string) => {
    const trimmed = body.trim();

    if (!trimmed || isLoading) {
      return false;
    }

    try {
      await trigger({ activityId, body: trimmed }).unwrap();
      return true;
    } catch {
      return false;
    }
  };

  return { submit, isLoading };
}
