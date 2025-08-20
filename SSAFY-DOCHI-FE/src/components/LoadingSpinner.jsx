import React from 'react';
import loadingGif from '../assets/loading.gif';

const LoadingSpinner = ({ 
  size = 'medium', 
  color = '#bf7d2c', 
  text = '', 
  type = 'gif' // 'gif', 'spinner', 'dots'
}) => {
  const sizeClasses = {
    extraSmall: 'w-4 h-4',
    small: 'w-12 h-12',
    medium: 'w-20 h-20', 
    large: 'w-32 h-32',
    xlarge: 'w-40 h-40'
  };

  if (type === 'gif') {
    return (
      <div className="flex items-center justify-center gap-2">
        <img 
          src={loadingGif} 
          alt="Loading..." 
          className={sizeClasses[size]}
          style={{ 
            animationDuration: '0.5s'
          }}
        />
        {text && <span className="text-sm" style={{ color }}>{text}</span>}
      </div>
    );
  }

  if (type === 'dots') {
    const dotSizes = {
      extraSmall: 'w-1 h-1',
      small: 'w-2 h-2',
      medium: 'w-3 h-3', 
      large: 'w-4 h-4',
      xlarge: 'w-5 h-5'
    };
    
    return (
      <div className="flex items-center justify-center gap-2">
        <div className="flex space-x-1">
          <div 
            className={`${dotSizes[size]} rounded-full animate-bounce`}
            style={{ backgroundColor: color }}
          ></div>
          <div 
            className={`${dotSizes[size]} rounded-full animate-bounce`}
            style={{ 
              backgroundColor: color,
              animationDelay: '0.1s' 
            }}
          ></div>
          <div 
            className={`${dotSizes[size]} rounded-full animate-bounce`}
            style={{ 
              backgroundColor: color,
              animationDelay: '0.2s' 
            }}
          ></div>
        </div>
        {text && <span className="text-sm" style={{ color }}>{text}</span>}
      </div>
    );
  }

  // Default spinner
  return (
    <div className="flex items-center justify-center gap-2">
      <div 
        className={`${sizeClasses[size]} border-2 border-t-transparent rounded-full animate-spin`}
        style={{ borderColor: `${color}30`, borderTopColor: color }}
      ></div>
      {text && <span className="text-sm" style={{ color }}>{text}</span>}
    </div>
  );
};

export default LoadingSpinner;