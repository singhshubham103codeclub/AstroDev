import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createReviewSchema, type CreateReviewInput } from '@astrodev/validations';
import { ApiClientError } from '@/lib/api';
import { submitReview } from '@/services/astrology.service';

export const REVIEW_CONFIRMATION = 'Thank you. Your review has been submitted for moderation.';

export function useSubmitReview(token: string | null) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateReviewInput) => {
      if (!token) throw new Error('Please sign in to review a consultation.');
      const parsed = createReviewSchema.safeParse(input);
      if (!parsed.success)
        throw new Error(parsed.error.issues[0]?.message ?? 'Please check your review.');
      try {
        return await submitReview(parsed.data, token);
      } catch (error) {
        if (error instanceof ApiClientError) {
          if (error.status === 409) throw new Error('You have already reviewed this consultation.');
          if (error.status === 401) throw new Error('Please sign in again to submit your review.');
        }
        throw error;
      }
    },
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['public-reviews'] });
    },
    onSettled: () => {
      void cache.invalidateQueries({ queryKey: ['review-bookings'] });
    },
  });
}
