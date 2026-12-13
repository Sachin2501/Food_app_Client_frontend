export function getMealTimeContext(date = new Date()) {
  const hour = date.getHours();

  if (hour >= 5 && hour < 11) {
    return {
      greeting: 'Good morning',
      kicker: 'Breakfast & Tiffins',
      suggestion: 'Hot masala dosa, soft idlis, poha, and fresh juice from neighbourhood kitchens.',
      quickPicks: ['Dosa', 'Idli', 'Poha', 'Juice'],
    };
  }

  if (hour >= 11 && hour < 16) {
    return {
      greeting: 'Good afternoon',
      kicker: 'Lunch Specials',
      suggestion: 'Stuffed parathas, poori bhaji combos, and South Indian meals cooked fresh.',
      quickPicks: ['Paratha', 'Poori', 'Dosa'],
    };
  }

  if (hour >= 16 && hour < 19) {
    return {
      greeting: 'Good evening',
      kicker: 'Evening Snacks',
      suggestion: 'Tea-time snacks made to order — crisp medu vada, bonda, pancakes, and juice.',
      quickPicks: ['Vada', 'Bonda', 'Pancake', 'Juice'],
    };
  }

  return {
    greeting: 'Good evening',
    kicker: 'Dinner & Local Meals',
    suggestion: 'Freshly cooked tiffins and local meals delivered hot in 25–35 mins.',
    quickPicks: ['Paratha', 'Dosa', 'Poori', 'Idli'],
  };
}
