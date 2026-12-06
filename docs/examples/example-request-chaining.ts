import { createApiFetcher } from 'fetchff';

const api = createApiFetcher({
  baseURL: 'https://example.com/api',
  endpoints: {
    getUser: { url: '/user' },
    createPost: { url: '/post', method: 'POST' },
  },
});

interface PostData {
  title: string;
  content: string;
}

export async function fetchUserAndCreatePost(
  userId: number,
  postData: PostData,
) {
  // Fetch user data
  const { data: userData } = await api.getUser({ params: { userId } });

  // Create a new post with the fetched user data
  return await api.createPost({
    body: {
      ...postData,
      userId: userData.id,
    },
  });
}

// Invoke fetchUserAndCreatePost(userId, postData) from your application.
